import { createMultiTenantConfig } from "@toonflow/multi-tenant-scaffold/build";

// gmcut SaaS 版的模型服务：替代官方的模型服务与账务模块（两者在 gmcut 中不随站点预装）。
export default createMultiTenantConfig({
  name: "gatemux",
  version: "1.0.0",
  displayName: "GateMux 模型服务",
  description: "成员用自己的 GateMux 账号调用 GateMux 模型，费用由 GateMux 记到成员本人或其企业。",
  packageId: "gmcut.gatemux",
  roles: [
    "admin",
    "user"
  ],
  provides: [
    "models.catalog"
  ],
  bundle: true,
  api: "module",
  entries: {
    server: "server/index.ts"
  }
}, import.meta.url);
