import type { Request } from "express";
import { Toonflow } from "./toonflow";
import { GateMux, gatemuxCapabilities } from "./gatemux";
import type { Channel, ChannelCapabilities } from "./types";

const fullCapabilities: ChannelCapabilities = { account: true, pluginMarket: true, community: true, advertisements: true, customProviders: true, gatemuxAuth: false };
const channels = new Map<string, { channel: Channel; capabilities: ChannelCapabilities }>([
  ["toonflow", { channel: new Toonflow(), capabilities: fullCapabilities }],
  ["gatemux", { channel: new GateMux(), capabilities: gatemuxCapabilities }],
]);

function getEntry() {
  // gmcut 发行版默认使用 GateMux 渠道；设置 TOONFLOW_CHANNEL=toonflow 可回到上游行为。
  const id = process.env.TOONFLOW_CHANNEL?.trim() || "gatemux";
  const entry = channels.get(id);
  if (!entry) throw Object.assign(new Error("渠道未配置，请检查 TOONFLOW_CHANNEL"), { status: 503 });
  return { id, ...entry };
}

export function getChannel(): Channel {
  return getEntry().channel;
}

export function getChannelInfo() {
  const { id, capabilities } = getEntry();
  return { id, capabilities };
}

// 社区来源由已启用的提供方决定。只有它明确选择云端，公开读取才能继续走部署渠道。
type LocalChannel = Channel & import("@toonflow/multi-tenant-scaffold/host/utils/channel/types").Channel;
type LocalChannelProvider = (req: Request) => Promise<LocalChannel | undefined>;
export async function localChannel(req: Request) {
  if (!req.baseUrl.toLowerCase().startsWith("/api/channel/community/")) return undefined;
  const { requireCapability } = await import("@/utils/multiTenant/registry");
  return requireCapability<{ localChannelFor: LocalChannelProvider }>("community.channel").localChannelFor(req);
}
