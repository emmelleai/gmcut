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
import { memberAccessToken } from "./webAuth";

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
  async run({ execution, execute }) {
    const attempt = attemptOf(execution);
    const { value } = await execute(undefined, attempt);
    return { value, billing: undefined, attempt };
  },
  orderAttempts: async execution => [attemptOf(execution)],
  beginAttempt: async () => true,
  succeedAttempt: async () => {},
  failAttempt: async () => {},
} satisfies PlatformModels<PlatformRoute>;
