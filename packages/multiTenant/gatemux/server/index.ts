import type { HostModule } from "@toonflow/multi-tenant-scaffold/host/control";
import { platformModelService } from "@toonflow/multi-tenant-scaffold/host/utils/gatemux/platform";

// 实现在宿主 apps/server/src/utils/gatemux/platform.ts（与单机版共用 GateMux 供应商与授权代码），这里只把它作为 models.catalog 交给宿主。
export { platformModelService };

export default {
  name: "gatemux",
  memberFeatures: ["models.catalog"],
  access: { public: [], shared: [], user: [], unaudited: [] },
  prepare: async () => {},
  hostAccess: {
    // 平台模型目录：页面外壳启动要读，管理员与成员都能读。
    shared: ["GET /api/ai/models", "GET /api/ai/media/models"],
    // 成员的模型调用：文本生成、媒体报价与生成、本人任务的状态与取消。
    user: ["generate", "media/price", "media/generate", "media/tasks/status", "media/tasks/cancel"].map(name => `POST /api/ai/${name}`),
  },
} satisfies HostModule;
