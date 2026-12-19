import { createHash, createPublicKey, verify } from "node:crypto";
import type { KeyObject } from "node:crypto";
import { resolve } from "node:path";
import { z } from "zod";
import type { Request, Response } from "express";
import { readFile, writeAtomic } from "@toonflow/file";
import { dataDirectory } from "@/utils/multiTenant/control";
import { apiUrl, clientId } from "./auth";
import { clearMemberCredential, findMember, isWebLoginEnabled, syncEnterpriseTeam } from "./webAuth";

// GateMux 安全事件回调（POST /api/gatemux/web/events），格式见 https://gatemux.cn/docs/security-events.md。
// GateMux 用 ED25519 对“协议标识、事件编号、本应用 client_id、时间戳、请求体 SHA-256”五行签名；同一事件可能重发、到达顺序不保证。

const signatureTolerance = 300;
const keysLifetime = 60 * 60_000;
const keysRetryInterval = 5 * 60_000;
const appStateFile = resolve(dataDirectory, "gatemuxApp.json");

const eventSchema = z.object({
  id: z.string().min(1).max(128),
  type: z.string().min(1).max(64),
  created_at: z.number(),
  data: z.record(z.string(), z.unknown()).nullish(),
});
const revokedSchema = z.object({
  user_id: z.string().min(1).max(191),
  reason: z.string().max(64).optional(),
  token_fingerprints: z.array(z.string().max(64)).max(100).optional(),
});
const appStateSchema = z.object({ status: z.enum(["active", "suspended", "archived"]), changedAt: z.number() });
type AppState = z.infer<typeof appStateSchema>;

let signingKeys: { fetchedAt: number; keys: KeyObject[] } | undefined;
let appState: AppState | undefined;

function fail(message: string, status: number): never {
  throw Object.assign(new Error(message), { status });
}

async function readKeys(refresh = false) {
  if (!refresh && signingKeys && Date.now() - signingKeys.fetchedAt < keysLifetime) return signingKeys.keys;
  const response = await fetch(`${apiUrl}/.well-known/jwks.json`, { signal: AbortSignal.timeout(10_000) });
  const body = await response.json().catch(() => null) as { keys?: unknown } | null;
  if (!response.ok || !Array.isArray(body?.keys)) throw new Error(`读取 GateMux 签名公钥失败（${response.status}）`);
  const keys = body.keys.flatMap((key: { kty?: unknown; crv?: unknown; x?: unknown }) => {
    if (key?.kty !== "OKP" || key.crv !== "Ed25519" || typeof key.x !== "string") return [];
    try { return [createPublicKey({ key: { kty: "OKP", crv: "Ed25519", x: key.x }, format: "jwk" })]; }
    catch { return []; }
  });
  signingKeys = { fetchedAt: Date.now(), keys };
  return keys;
}

async function isSigned(req: Request, body: Buffer) {
  const id = req.get("x-gatemux-event-id");
  const timestamp = req.get("x-gatemux-timestamp");
  const signature = req.get("x-gatemux-signature");
  if (!id || id.length > 128 || !timestamp || !/^\d{1,12}$/.test(timestamp) || !signature || !/^[0-9a-f]{128}$/i.test(signature)) return false;
  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > signatureTolerance) return false;
  const message = Buffer.from(["gatemux-security-event/v1", id, clientId, timestamp, createHash("sha256").update(body).digest("hex")].join("\n"));
  const bytes = Buffer.from(signature, "hex");
  const matches = (keys: KeyObject[]) => keys.some(key => verify(null, message, key, bytes));
  if (matches(await readKeys())) return true;
  // GateMux 换了签名公钥时缓存里只有旧公钥：隔一段时间才重读一次，伪造的请求不能让服务端反复去取公钥。
  if (signingKeys && Date.now() - signingKeys.fetchedAt < keysRetryInterval) return false;
  return matches(await readKeys(true));
}

/**
 * 应用状态（暂停、下线）只在收到 app.* 事件时改变，按事件时间取最新的，重发和乱序不会改回旧状态。
 * ACT: 状态记在本实例数据目录的 gatemuxApp.json；多实例部署时各实例只认自己收到的事件，需要改存数据库。
 */
async function readAppState() {
  appState ??= await readFile(appStateFile, "utf8")
    .then(text => appStateSchema.parse(JSON.parse(text)))
    .catch((cause: NodeJS.ErrnoException) => {
      if (cause.code !== "ENOENT") console.warn("[GateMux 安全事件] 应用状态文件无效，按正常处理");
      return { status: "active" as const, changedAt: 0 };
    });
  return appState;
}

async function changeAppState(status: AppState["status"], changedAt: number) {
  if (changedAt < (await readAppState()).changedAt) return;
  appState = { status, changedAt };
  await writeAtomic(appStateFile, JSON.stringify(appState));
}

/** gmcut 的 GateMux 应用被暂停或下线时，模型调用直接给出说明，不再去请求 GateMux。 */
export async function assertAppAvailable() {
  const { status } = await readAppState();
  if (status === "suspended") fail("gmcut 的 GateMux 应用已被暂停，暂时无法使用模型，请稍后再试", 503);
  if (status === "archived") fail("gmcut 的 GateMux 应用已下线，无法使用模型", 503);
}

/** 接收 GateMux 安全事件：验签后处理，成功返回 204；签名不对返回 401，GateMux 会按退避重试。 */
export async function receiveSecurityEvent(req: Request, res: Response) {
  if (!isWebLoginEnabled()) fail("接口不存在", 404);
  const body = Buffer.isBuffer(req.body) ? req.body : undefined;
  if (!body || !await isSigned(req, body)) {
    console.warn("[GateMux 安全事件] 签名校验未通过");
    fail("签名无效", 401);
  }
  let parsed: unknown;
  try { parsed = JSON.parse(body.toString("utf8")); }
  catch { fail("事件格式无效", 400); }
  const event = eventSchema.safeParse(parsed);
  if (!event.success || event.data.id !== req.get("x-gatemux-event-id")) fail("事件格式无效", 400);
  const { type, data, created_at: createdAt } = event.data;

  if (type === "grant.revoked") {
    const revoked = revokedSchema.safeParse(data);
    if (!revoked.success) fail("事件格式无效", 400);
    // 只按 GateMux 用户编号找成员，日志不记编号。处理可以重复执行，重发的事件不用另外去重。
    const userId = await findMember(revoked.data.user_id);
    if (userId) await clearMemberCredential(userId, revoked.data.token_fingerprints);
    // GateMux 账号被停用或注销（含企业停用成员）时移出企业团队。
    if (userId && ["account_disabled", "account_closed"].includes(revoked.data.reason ?? "")) await syncEnterpriseTeam(userId, null);
    console.log(`[GateMux 安全事件] 授权已撤销（${revoked.data.reason ?? "未说明原因"}）`);
  } else if (type === "app.suspended" || type === "app.archived" || type === "app.restored") {
    await changeAppState(type === "app.restored" ? "active" : type === "app.suspended" ? "suspended" : "archived", createdAt);
    console.warn(`[GateMux 安全事件] ${type}`);
  }
  // grant.budget_exhausted：成员下次调用时 GateMux 返回 budget_exceeded，由错误提示说明；test 与其他类型只确认收到。
  res.status(204).end();
}
