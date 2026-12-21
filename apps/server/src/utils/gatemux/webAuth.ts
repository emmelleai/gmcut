import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import type { Request, Response } from "express";
import { createSecret } from "@toonflow/multi-tenant-scaffold";
import { getChannelInfo } from "@/utils/channel";
import { loginExternalUser } from "@/utils/multiTenant/accounts";
import { accessControl, accounts, dataDirectory } from "@/utils/multiTenant/control";
import { isEnabled } from "@/utils/multiTenant/mode";
import { getCapability } from "@/utils/multiTenant/registry";
import { apiUrl, clientId, scopes } from "./auth";

// SaaS 版的“用 GateMux 登录”：重定向式授权（授权码 + PKCE），说明见 .agent/gatemuxContext.md 的“SaaS 版（方案 A）”。
// 授权流程状态封在加密的短期 Cookie 里，各实例无需共享内存；令牌加密后随成员的外部身份保存，不下发前端。

export type GatemuxWebCredential = {
  accessToken: string; accessExpiresAt: number; refreshToken: string; refreshExpiresAt: number; scope: string; accountId: string | null;
};
/** 登录失败时回到首页带的原因，登录页据此提示。 */
type LoginError = "cancelled" | "expired" | "disabled" | "closed" | "uninitialized" | "failed";

const provider = "gatemux";
const callbackPath = "/api/gatemux/web/callback";
const flowCookie = "gmcutGatemuxLogin";
const flowLifetime = 10 * 60_000;
// 交给模型调用的 access token 至少还能用这么久，媒体任务提交后还要轮询一段时间。
const refreshMargin = 20 * 60_000;
const refreshing = new Map<string, Promise<string>>();
const secret = createSecret(dataDirectory);
// 签发 client_secret 后换令牌和刷新都必须带上；只在启动时读取一次，不留给之后加载的插件和子进程。
const clientSecret = process.env.GATEMUX_CLIENT_SECRET?.trim() || undefined;
delete process.env.GATEMUX_CLIENT_SECRET;

const callbackQuery = z.object({
  code: z.string().min(1).max(2048).optional(),
  state: z.string().min(1).max(256).optional(),
  error: z.string().max(128).optional(),
});
const tokenResponse = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1),
  expires_in: z.number().positive(),
  refresh_expires_in: z.number().positive().optional(),
  scope: z.string().optional(),
});
const accountResponse = z.object({
  user_id: z.string().min(1).max(191),
  account_id: z.string().nullish(),
  email_masked: z.string().nullish(),
  // 申请了 org:profile、授权记到企业、企业所有者开启“允许应用读取成员信息”且员工同意时才有值，否则为 null。
  org: z.object({ account_id: z.string().min(1).max(100).nullish(), name: z.string(), role: z.string().nullish() }).nullish(),
});
// 网页版多申请 org:profile，用来按企业自动建团队；桌面端的授权权限不变。
const webScopes = [...scopes, "org:profile"];
// GateMux 企业角色里能管理成员的两种；接任企业团队的队长。
const enterpriseAdmins = ["owner", "admin"];

type TeamAccess = { syncEnterprise(userId: string, enterprise: { key: string; name: string; admin: boolean } | null): Promise<void> };
/** 按成员这次登录所属的 GateMux 企业同步企业团队（团队模块未安装时跳过）。失败只记日志，不影响登录和回调。 */
export async function syncEnterpriseTeam(userId: string, enterprise: { key: string; name: string; admin: boolean } | null) {
  try {
    await getCapability<TeamAccess>("team.access")?.syncEnterprise(userId, enterprise);
  } catch (cause) {
    console.warn(`[GateMux 企业团队] 同步失败：${(cause as Error)?.message ?? cause}`);
  }
}

/** 多租户站点且当前渠道启用了 GateMux 授权时，成员用 GateMux 账号登录。 */
export function isWebLoginEnabled() {
  return isEnabled() && getChannelInfo().capabilities.gatemuxAuth;
}

// 回调地址必须与 GateMux 应用登记的完全一致。反向代理后面 req.protocol 可能不是 https，正式站点用 GATEMUX_REDIRECT_URI 指定。
function redirectUri(req: Request) {
  return process.env.GATEMUX_REDIRECT_URI?.trim() || `${req.protocol}://${req.get("host")}${callbackPath}`;
}

function cookieOptions(uri: string) {
  // 从 gatemux.cn 跳回是跨站导航，SameSite=Strict 的 Cookie 不会带上，所以流程 Cookie 用 Lax，且只发给回调地址。
  return { httpOnly: true, sameSite: "lax" as const, secure: uri.startsWith("https://"), path: callbackPath };
}

function backToLogin(res: Response, error: LoginError) {
  res.set("Cache-Control", "no-store").redirect(303, `/?gatemuxLogin=${error}`);
}

async function gatemux(path: string, init: { form?: Record<string, string>; token?: string }) {
  const response = await fetch(apiUrl + path, {
    method: init.form ? "POST" : "GET",
    headers: {
      ...init.form ? { "Content-Type": "application/x-www-form-urlencoded" } : {},
      ...init.token ? { Authorization: `Bearer ${init.token}` } : {},
    },
    body: init.form && new URLSearchParams(init.form),
    signal: AbortSignal.timeout(20_000),
  });
  return { status: response.status, data: await response.json().catch(() => null) as unknown };
}

function upstreamCode(data: unknown) {
  const value = data as { error?: unknown } | null;
  const error = value?.error;
  return typeof error === "string" ? error : typeof (error as { code?: unknown })?.code === "string" ? (error as { code: string }).code : "";
}

function toCredential(tokens: z.infer<typeof tokenResponse>, accountId: string | null): GatemuxWebCredential {
  const now = Date.now();
  return {
    accessToken: tokens.access_token,
    accessExpiresAt: now + tokens.expires_in * 1000,
    refreshToken: tokens.refresh_token,
    refreshExpiresAt: now + (tokens.refresh_expires_in ?? 90 * 86400) * 1000,
    scope: tokens.scope ?? webScopes.join(" "),
    accountId,
  };
}

/** 跳转到 GateMux 授权页。 */
export async function startWebLogin(req: Request, res: Response) {
  if (!isWebLoginEnabled() || res.locals.adminPath) throw Object.assign(new Error("接口不存在"), { status: 404 });
  const verifier = randomBytes(32).toString("base64url");
  const state = randomBytes(16).toString("base64url");
  const uri = redirectUri(req);
  const flow = await secret.seal({ verifier, state, redirectUri: uri, expiresAt: Date.now() + flowLifetime }, "gatemuxLogin");
  res.cookie(flowCookie, flow, { ...cookieOptions(uri), maxAge: flowLifetime, encode: String });
  const url = new URL("/v1/oauth/authorize", apiUrl);
  url.search = new URLSearchParams({
    response_type: "code", client_id: clientId, redirect_uri: uri, state, scope: webScopes.join(" "),
    code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256",
  }).toString();
  res.set("Cache-Control", "no-store").redirect(302, url.href);
}

/** GateMux 授权后的回调：换令牌、取 GateMux 账号、登录或新建成员账号，回到首页。 */
export async function finishWebLogin(req: Request, res: Response) {
  if (!isWebLoginEnabled() || res.locals.adminPath) throw Object.assign(new Error("接口不存在"), { status: 404 });
  const query = callbackQuery.safeParse(req.query);
  const sealed = (req.get("cookie") ?? "").split(";").map(value => value.trim()).find(value => value.startsWith(`${flowCookie}=`))?.slice(flowCookie.length + 1);
  const flow = sealed ? await secret.open(sealed, "gatemuxLogin").catch(() => undefined) : undefined;
  const uri = typeof flow?.redirectUri === "string" ? flow.redirectUri : redirectUri(req);
  res.clearCookie(flowCookie, cookieOptions(uri));
  if (!query.success) return backToLogin(res, "failed");
  if (query.data.error) {
    if (query.data.error !== "access_denied") console.warn(`[GateMux 登录] 授权页返回 ${query.data.error}`);
    return backToLogin(res, query.data.error === "access_denied" ? "cancelled" : "failed");
  }
  // 状态不一致、流程过期或换了浏览器都当作过期，请成员重新登录，不提示具体原因。
  const verifier = flow?.verifier;
  const code = query.data.code;
  if (!flow || typeof verifier !== "string" || Number(flow.expiresAt) <= Date.now() || !code || query.data.state !== flow.state) {
    return backToLogin(res, "expired");
  }

  const token = await gatemux("/v1/oauth/token", {
    form: {
      grant_type: "authorization_code", code, code_verifier: verifier, client_id: clientId, redirect_uri: uri,
      ...clientSecret ? { client_secret: clientSecret } : {},
    },
  });
  const tokens = token.status === 200 ? tokenResponse.safeParse(token.data) : undefined;
  if (!tokens?.success) {
    console.warn(`[GateMux 登录] 换取令牌失败（${token.status}${upstreamCode(token.data) ? `，${upstreamCode(token.data)}` : ""}）`);
    return backToLogin(res, upstreamCode(token.data) === "invalid_grant" ? "expired" : "failed");
  }
  const revoke = () => gatemux("/v1/oauth/revoke", { form: { token: tokens.data.refresh_token } }).catch(() => undefined);

  // 账号主键用 GateMux 的 user_id：同一企业的员工共用 account_id，不能用它区分成员。
  const me = await gatemux("/v1/account/me", { token: tokens.data.access_token });
  const account = me.status === 200 ? accountResponse.safeParse(me.data) : undefined;
  if (!account?.success) {
    console.warn(`[GateMux 登录] 读取账号失败（${me.status}${upstreamCode(me.data) ? `，${upstreamCode(me.data)}` : ""}）`);
    await revoke();
    return backToLogin(res, "failed");
  }

  const credential = toCredential(tokens.data, account.data.account_id ?? null);
  try {
    await loginExternalUser(req, res, {
      provider,
      subject: account.data.user_id,
      name: account.data.email_masked || "gatemux",
      credential: await secret.seal(credential, "gatemuxCredential"),
    });
  } catch (cause) {
    // 登录不成功时撤销这次授权，不在 GateMux 留下用不上的授权。
    await revoke();
    const failure = cause as { status?: number; message?: string };
    if (failure.status === 403) return backToLogin(res, failure.message === "账号已禁用" ? "disabled" : "closed");
    if (failure.message === "请先设置超级管理员账号") return backToLogin(res, "uninitialized");
    console.warn(`[GateMux 登录] 建立会话失败：${failure.message ?? cause}`);
    return backToLogin(res, "failed");
  }
  // 企业的 account_id 由同一企业的员工共用，作为企业团队的标识。
  const { org } = account.data;
  const enterpriseKey = org?.account_id || account.data.account_id;
  const userId = await findMember(account.data.user_id).catch(() => null);
  if (userId) {
    await syncEnterpriseTeam(userId, org && enterpriseKey
      ? { key: enterpriseKey, name: org.name, admin: enterpriseAdmins.includes(org.role ?? "") } : null);
  }
  res.set("Cache-Control", "no-store").redirect(303, "/");
}

function reauthorize(): never {
  throw Object.assign(new Error("GateMux 授权已失效，请退出登录后重新用 GateMux 账号登录"), { status: 401 });
}

async function openSealed(sealed: string | null) {
  const credential = sealed ? await secret.open(sealed, "gatemuxCredential").catch(() => undefined) as GatemuxWebCredential | undefined : undefined;
  return typeof credential?.accessToken === "string" && typeof credential.refreshToken === "string" ? credential : undefined;
}

async function openCredential(userId: string) {
  return openSealed(await accessControl(() => accounts.readExternalCredential(userId, provider)));
}

const isFresh = (credential: GatemuxWebCredential) => credential.accessExpiresAt - Date.now() > refreshMargin;

async function readAccessToken(userId: string) {
  const saved = await openCredential(userId);
  if (!saved) reauthorize();
  if (isFresh(saved)) return saved.accessToken;
  // 用对象接回调里的结果：TypeScript 不会因回调里的赋值放宽局部变量的收窄。
  const result: { accessToken?: string; outcome?: "reauthorize" | "unavailable" } = {};
  // 按成员锁住凭据再续期：别的实例刚续过期时，这里读到的已是新令牌，不会再拿被轮换掉的旧 refresh token 去续。
  await accessControl(() => accounts.updateExternalCredential(userId, provider, async sealed => {
    const credential = await openSealed(sealed);
    if (!credential || credential.refreshExpiresAt <= Date.now()) {
      result.outcome = "reauthorize";
      return;
    }
    if (isFresh(credential)) {
      result.accessToken = credential.accessToken;
      return;
    }
    const token = await gatemux("/v1/oauth/token", {
      form: {
        grant_type: "refresh_token", refresh_token: credential.refreshToken, client_id: clientId,
        ...clientSecret ? { client_secret: clientSecret } : {},
      },
    });
    const tokens = token.status === 200 ? tokenResponse.safeParse(token.data) : undefined;
    if (!tokens?.success) {
      console.warn(`[GateMux 授权] 续期失败（${token.status}${upstreamCode(token.data) ? `，${upstreamCode(token.data)}` : ""}）`);
      // 授权被撤销、过期或成员在 GateMux 停用：清掉保存的令牌，请成员重新登录。
      if (token.status === 400 || token.status === 401) {
        result.outcome = "reauthorize";
        return null;
      }
      result.outcome = "unavailable";
      return;
    }
    const next = toCredential(tokens.data, credential.accountId);
    result.accessToken = next.accessToken;
    return secret.seal(next, "gatemuxCredential");
  }));
  if (result.outcome === "unavailable") throw Object.assign(new Error("GateMux 暂时无法续期授权，请稍后重试"), { status: 502 });
  if (result.outcome === "reauthorize" || !result.accessToken) reauthorize();
  return result.accessToken;
}

/**
 * 成员调用 GateMux 模型用的 access token；剩余有效期不足 20 分钟时先用 refresh token 续期（GateMux 每次续期都轮换 refresh token）。
 * 同一进程内同一成员的续期合并成一次；跨实例由数据库行锁排队（MySQL），见 updateExternalCredential。
 */
export function memberAccessToken(userId: string) {
  let pending = refreshing.get(userId);
  if (!pending) {
    pending = readAccessToken(userId).finally(() => refreshing.delete(userId));
    refreshing.set(userId, pending);
  }
  return pending;
}

/** GateMux 用户编号对应的成员账号编号；没有用 GateMux 登录过时返回 null。 */
export function findMember(gatemuxUserId: string) {
  return accessControl(() => accounts.findExternalUser(provider, gatemuxUserId));
}

/**
 * 清掉成员保存的 GateMux 令牌，成员下次调用模型时提示重新登录。
 * 传入令牌指纹（sha256 十六进制的前 16 位）时，只在保存的令牌属于被撤销的那次授权时才清：成员已重新登录拿到新授权的，不受迟到或重发的事件影响。
 */
export async function clearMemberCredential(userId: string, fingerprints?: string[]) {
  if (fingerprints?.length) {
    const credential = await openCredential(userId);
    const fingerprint = (token: string) => createHash("sha256").update(token).digest("hex").slice(0, 16);
    if (!credential || ![credential.accessToken, credential.refreshToken].some(token => fingerprints.includes(fingerprint(token)))) return;
  }
  await accessControl(() => accounts.writeExternalCredential(userId, provider, null));
}
