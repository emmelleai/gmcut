import { createMultiTenantConfig } from "@toonflow/multi-tenant-scaffold/build";

export default createMultiTenantConfig({
  name: "models",
  version: "1.1.0",
  displayName: "模型服务",
  setupPrompt: { order: 40, afterLogin: true },
  description: "模型供应商、路由和调用策略。",
  packageId: "toonflow.models",
  roles: [
    "admin",
    "user"
  ],
  provides: [
    "models.catalog"
  ],
  // gmcut：SaaS 站点的模型由 gatemux 模块提供、费用由 GateMux 结算，官方模型服务与账务模块不随站点预装。
  bundle: false,
  api: "module",
  entries: {
    server: "server/index.ts",
    admin: "admin/index.ts"
  },
  routes: [
    {
      directory: "server/routes",
      prefix: "models"
    }
  ]
}, import.meta.url);
