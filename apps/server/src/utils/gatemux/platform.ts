import { randomUUID } from "node:crypto";
import { createSecret } from "@toonflow/multi-tenant-scaffold";
import type { MediaModel } from "@toonflow/tools-scaffold/runtime";
import { getModelLimits, getModelReasoning, providerSchema } from "@/utils/ai/provider";
import type { MediaUpstream, ModelKind, PlatformAttempt, PlatformExecution, PlatformModels, PlatformRoute, PlatformTarget, PlatformTextModel, PlatformUpstreams, TextUpstream } from "@/utils/ai/platformModels";
import { catalogMediaModel } from "@/utils/media/generation";
import { validateMediaProviderSource } from "@/utils/media/provider";
import { currentIdentity } from "@/utils/multiTenant/context";
import { dataDirectory } from "@/utils/multiTenant/control";
import { apiUrl } from "./auth";
import { mediaProviderSource as source } from "./media";
import { parseModels, providerId } from "./models";
import type { GatemuxModelCache } from "./models";
import { assertAppAvailable } from "./securityEvents";
import { clearMemberCredential, memberAccessToken } from "./webAuth";

// SaaS 版的模型服务：成员用自己的 GateMux 授权调用 GateMux 模型，费用由 GateMux 记到成员本人或其企业，站点不预占、不结算。
// 由 gatemux 多租户模块作为 models.catalog 交给宿主，说明见 .agent/gatemuxContext.md 的“SaaS 版（方案 A）”。

const label = "GateMux";
const mediaMetadata = validateMediaProviderSource(source);
const secret = createSecret(dataDirectory);
const catalogLifetime = 10 * 60_000;
let textModels: (GatemuxModelCache & { pending?: Promise<GatemuxModelCache["models"]> }) | undefined;

function fail(message: string, status: number): never {
  throw Object.assign(new Error(message), { status });
}

function memberId() {
  const identity = currentIdentity();
  if (identity?.role !== "user") fail("请用 GateMux 账号登录后使用模型", 401);
  return identity.id;
}

/**
 * GateMux 文本模型目录。
 * ACT: 所有成员共用一份缓存（10 分钟），用第一个触发刷新的成员的授权读取；企业限制某个成员不能用的模型由调用时的 model_not_allowed 提示。
 */
async function listTextModels(userId: string) {
  if (textModels && Date.now() - textModels.fetchedAt < catalogLifetime) return textModels.models;
  textModels ??= { fetchedAt: 0, models: [] };
  textModels.pending ??= (async () => {
    const token = await memberAccessToken(userId);
    const response = await fetch(`${apiUrl}/v1/models`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20_000) });
    const models = parseModels(response.status, await response.json().catch(() => null));
    textModels = { fetchedAt: Date.now(), models };
    return models;
  })().finally(() => { if (textModels) delete textModels.pending; });
  // 已有旧目录时先用旧的，后台刷新失败不影响成员选模型。
  if (textModels.models.length) {
    textModels.pending.catch(cause => console.warn("[GateMux 模型] 刷新文本模型目录失败", cause instanceof Error ? cause.message : cause));
    return textModels.models;
  }
  return textModels.pending;
}

function textProvider(token: string, models: GatemuxModelCache["models"]) {
  return providerSchema.parse({ apiUrl: `${apiUrl}/v1`, apiKey: token, protocol: "openai-completions", models });
}

function mediaModel(type: ModelKind, modelId: string) {
  const model = mediaMetadata.models.find(item => item.id === modelId && item.type === type);
  if (!model) fail("所选模型不存在，请重新选择", 400);
  return model;
}

function target(modelId: string): PlatformTarget {
  return { target: "backend", providerId, upstreamModelId: modelId, weight: 0 };
}

/** 建任务时封存成员与模型，任务在后台继续或服务重启后恢复时按它取这个成员的授权。 */
async function openSnapshot(snapshot: string, type: ModelKind, modelId: string) {
  const value = await secret.open(snapshot, "gatemuxRoute").catch(() => undefined);
  if (typeof value?.userId !== "string" || value.type !== type || value.modelId !== modelId) fail("任务记录与所选模型不一致，不能继续生成", 409);
  return value.userId;
}

async function resolve<K extends ModelKind>(type: K, requestedProvider: string, modelId: string, snapshot?: string): Promise<PlatformExecution<PlatformUpstreams[K]>> {
  if (requestedProvider !== providerId) fail("所选模型不存在，请重新选择", 400);
  await assertAppAvailable();
  const userId = snapshot ? await openSnapshot(snapshot, type, modelId) : memberId();
  if (type === "text") {
    const model = (await listTextModels(userId)).find(item => item.id === modelId) ?? fail("所选模型不存在，请重新选择", 400);
    const upstream: TextUpstream = { provider: textProvider(await memberAccessToken(userId), [model]), model };
    return { route: { id: modelId, label: model.label, type }, revision: 0, targets: [{ target: target(modelId), upstream: upstream as PlatformUpstreams[K] }] };
  }
  const model = mediaModel(type, modelId);
  const token = await memberAccessToken(userId);
  const upstream = { source, config: { apiKey: token }, upstreamModelId: modelId, cloud: false, secretValues: [token], model } as MediaUpstream;
  return { route: { id: modelId, label: model.label, type }, revision: 0, targets: [{ target: target(modelId), upstream: upstream as PlatformUpstreams[K] }] };
}

function attemptOf<Upstream>(execution: PlatformExecution<Upstream>): PlatformAttempt<Upstream> {
  const [first] = execution.targets;
  if (!first) fail("所选模型暂不可用", 503);
  return { route: execution.route, revision: execution.revision, ...first };
}

// GateMux 网关错误码对应的提示，与 mediaProvider.ts 的媒体提示一致。
const errorHints: Record<string, string> = {
  insufficient_balance: "GateMux 余额不足，请充值后重试（企业账号请联系企业管理员）",
  budget_exceeded: "已达到消费上限，可在 GateMux 控制台调整本应用的每月消费上限",
  app_rate_limited: "请求太频繁，请稍后再试",
  gateway_busy: "GateMux 服务繁忙，请稍后再试",
  upstream_unavailable: "模型服务暂时不可用，请稍后再试",
  member_disabled: "你的企业账号已被停用，请联系企业管理员",
  workspace_unavailable: "所在企业的 GateMux 工作区暂不可用，请联系企业管理员",
  realname_required: "请先在 GateMux 完成实名认证",
  model_not_allowed: "该模型当前不可用，请换一个模型",
  moderation_blocked: "内容未通过 GateMux 审核，请修改后重试",
  credential_invalid: "GateMux 授权已失效，请退出登录后重新用 GateMux 账号登录",
};
const budgetHints: Record<string, string> = {
  app_monthly: "本应用本月的消费已达上限，可在 GateMux 控制台调高 gmcut 的每月上限",
  member_daily: "你今天在企业中的消费已达上限，请联系企业管理员",
  member_monthly: "你本月在企业中的消费已达上限，请联系企业管理员",
  daily: "账户今天的预算已用完，可在 GateMux 控制台调整",
  monthly: "账户本月的预算已用完，可在 GateMux 控制台调整",
  app_per_request: "单次请求费用超过上限，请换用更便宜的模型或缩短输出",
};
const statusHints: Record<number, string> = {
  401: errorHints.credential_invalid!, 402: errorHints.insufficient_balance!, 429: errorHints.app_rate_limited!, 503: errorHints.upstream_unavailable!,
};

/**
 * 文本模型的上游错误由模型 SDK 拼成“状态码 + 错误正文”的文字，这里按其中的 GateMux 错误码或状态码换成中文提示。
 * 换出的错误带 code GATEMUX_ERROR，宿主据此原样显示给成员，其余错误仍显示通用提示。
 */
function friendlyError(cause: unknown) {
  const text = cause instanceof Error ? cause.message : String(cause);
  const code = Object.keys(errorHints).find(key => text.includes(key));
  const budgetWindow = code === "budget_exceeded" ? Object.keys(budgetHints).find(key => new RegExp(`"window"\\s*:\\s*"${key}"`).test(text)) : undefined;
  const status = Number(/^\s*(\d{3})\b/.exec(text)?.[1]);
  const message = (budgetWindow && budgetHints[budgetWindow]) ?? (code && errorHints[code]) ?? statusHints[status];
  return message ? Object.assign(new Error(message), { code: "GATEMUX_ERROR", status: status === 401 ? 401 : 502, cause }) : cause;
}

function noCharge(): never {
  fail("GateMux 模型由 GateMux 结算，站点没有计费记录", 409);
}

export const platformModelService = {
  targetKey: item => `${item.target}:${item.providerId}:${item.upstreamModelId}`,
  resolve,
  currentTerms: async () => undefined,
  async textCatalog(onEmpty) {
    const identity = currentIdentity();
    // 超级管理员没有 GateMux 授权，看不到模型目录。
    if (identity?.role !== "user") {
      onEmpty?.("text", "unconfigured");
      return [];
    }
    return (await listTextModels(identity.id)).map((model): PlatformTextModel => {
      const limits = getModelLimits(providerId, model);
      return {
        providerId, providerLabel: label, routeId: model.id, modelId: model.id, label: model.label, protocol: "openai-completions",
        contextWindow: limits.contextWindow, maxOutputTokens: limits.maxTokens,
        reasoningLevels: getModelReasoning(providerId, model, { protocol: "openai-completions" }).reasoningLevels,
      };
    });
  },
  async mediaCatalog() {
    return mediaMetadata.models.flatMap(model => catalogMediaModel({ id: providerId, label, supportsPrice: mediaMetadata.supportsPrice }, model)) as MediaModel[];
  },
  // 站点不报价：媒体估价由宿主 getMediaPrice 按 GateMux 公开价目算，实际以 GateMux 扣费为准。
  quote: () => null,
  quoteRequest: async () => null,
  async capture(type, requestedProvider, modelId, _request, context) {
    if (requestedProvider !== providerId) fail("所选模型不存在，请重新选择", 400);
    const userId = context?.actor?.role === "user" ? context.actor.id : memberId();
    if (type !== "text") mediaModel(type, modelId);
    // platformFunded：站点不预占也不结算，宿主据此跳过计费记录。
    return { modelRouteCipher: await secret.seal({ userId, type, modelId }, "gatemuxRoute"), platformFunded: true };
  },
  reserveSnapshot: async () => noCharge(),
  finalize: async () => undefined,
  claimSubmission: async () => randomUUID(),
  getCharge: async () => noCharge(),
  async run({ execution, context, execute }) {
    const attempt = attemptOf(execution);
    try {
      const { value } = await execute(undefined, attempt);
      return { value, billing: undefined, attempt };
    } catch (cause) {
      const error = friendlyError(cause);
      // GateMux 明确说令牌无效：清掉保存的令牌，之后的调用直接提示重新登录。
      if ((error as { status?: number }).status === 401 && context.actor?.role === "user") {
        await clearMemberCredential(context.actor.id).catch(() => undefined);
      }
      throw error;
    }
  },
  orderAttempts: async execution => [attemptOf(execution)],
  beginAttempt: async () => true,
  succeedAttempt: async () => {},
  failAttempt: async () => {},
} satisfies PlatformModels<PlatformRoute>;
