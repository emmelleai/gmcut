# gmcut 工作交接（2026-12-21 更新）

写给接手 gmcut 开发的 agent。先读本文，再按 [AGENTS.md](../AGENTS.md) 读 [gatemuxContext.md](gatemuxContext.md)（决策与交接说明，最权威）和 [gmcutUpstreamDiff.md](gmcutUpstreamDiff.md)（与上游的差异）。本文只汇总“现在做到哪、用户怎么协作、哪些坑踩过”，细节以那两份文档和代码为准。

## 一、项目是什么

- gmcut 是 HBAI-Ltd/Toonflow-app 的 fork，作为 GateMux（gatemux.cn）的第三方应用发布，所有模型走 GateMux，定位是 GateMux 生态的标杆应用（不以自身营收为主）。开源 MIT。
- 仓库：`origin` = `emmelleai/gmcut`，工作分支 `gmcut`（默认分支）。`upstream` = `https://github.com/HBAI-Ltd/Toonflow-app.git`，禁止推送。本地 `master` 已过时，与上游比较一律用 `upstream/master`。
- 两种形态：
  - 桌面客户端（Win / macOS / Linux）：已发布 v1.0.0～v1.1.0（v1.1.0 含上游 v2.1.0 更新，2026-12-21 发布），GateMux 轮询式授权（pat 90 天）。更新与官网在 `gmcut.gatemux.cn`（阿里云 OSS + CDN，`site.yml` 发布）。
  - SaaS 版（方案 A，2026-12-19 起）：多租户站点，成员用自己的 GateMux 账号网页登录（重定向式授权，access 1h + refresh 90d），费用记成员或其企业的 GateMux 账号，gmcut 不代收款；ICP、大模型备案等由 GateMux 负责。代码已基本完成，尚未部署。

## 二、用户的协作规则（必须遵守）

- 回复和思考用中文。
- 只在用户明确说“提交”“推送”时才 commit / push；“测过了，提交”表示用户已在 Mac 上测试通过。
- 每次提交、推送前扫描暂存区，确认没有密钥：

```bash
git diff --cached | grep -nE "^\+.*(LTAI[0-9A-Za-z]{8,}|AKIA[0-9A-Z]{12,}|(pat|sk|rt)-gatemux-[A-Za-z0-9]{8,}|BEGIN [A-Z ]*PRIVATE KEY|client_secret\s*[:=]\s*['\"][^'\"]{8,})"
```

- 绝不提交 GateMux 凭证、`client_secret`、签名证书、OSS AccessKey 或 GateMux 非公开资料。用户的测试管理员密码曾出现在截图里，任何地方都不要写。
- `.agent/timelineEditor.md` 是未跟踪文件，不是我们写的，不要动、不要提交；`packages/mcp/src/stdio.ts` 的权限位变化不要提交。
- 提交说明用中文，结尾加 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`（或当前环境给定的署名行）。
- 只做用户明确要求的事；用户常先要“分析一下”，确认后才说“开始”。给建议时给明确推荐，不要列一堆选项。用户否决的方案（例如公网收口“都不做了”）不要再提。
- 新增界面文案只写中文源文案，不改多语言字典、不跑 extract（用户要求翻译时再做）。
- 文件、目录、变量小驼峰；不加 `as` 别名；不写测试或自检文件；不手改 `apps/server/src/router.ts`（`bun run routes` 生成）。
- 多租户数据库只能加新迁移；不删除线上 OSS 对象和数据库记录（AGENTS.md“线上 OSS 与数据库保护”）。
- `bun.lock` 里出现 npmmirror 镜像地址是可以接受的。

## 三、工作环境

- 2026-12-21 会话在用户的 Mac 上（仓库路径 `/Users/cjzhao/pworkspace/Toonflow-app`），装有 bun（1.4.3；`packageManager` 为 1.4.5，CI 用 1.4.5），可直接执行 `bun run --filter '@toonflow/web' typecheck` 等检查，`gh` 已登录（ChangjunZhao）。之前的 Linux 会话没有 bun，只能做语法检查，已不适用。
- 用户的验证命令：`bun install`、`bun run build:multiTenant`、`bun run typecheck`、`bun run dev:server` + `bun run dev:web`。
- 需要重新生成 `router.ts` 时在 `apps/server` 执行 `bun run routes`。
- 查 GitHub Actions 可用公开 API `api.github.com/repos/emmelleai/gmcut/actions/runs` 或 `gh run view`；重跑失败作业可用 `gh run rerun <run-id> --failed`。

## 四、当前状态（截至 `50eb6243`，v1.1.0 已发布）

最近完成并推送的工作（按时间）：

| 提交 | 内容 |
| --- | --- |
| `3d7f6740` | SaaS 方案 A 设计文档 |
| `c68ea0ad` | 多租户站点 GateMux 网页登录（`utils/gatemux/webAuth.ts`，基座外部身份表迁移 `0003ExternalIdentity`） |
| `cb692251` | 多租户站点 GateMux 模型服务（`utils/gatemux/platform.ts`、`packages/multiTenant/gatemux` 模块） |
| `a74fe4ce` | GateMux 错误显示中文提示（`GATEMUX_ERROR`） |
| `a0b92cda` | GateMux 安全事件回调（`utils/gatemux/securityEvents.ts`） |
| `5ccd2741` | 团队项目人人可共享；GateMux 企业成员按 `org:profile` 自动成团（团队模块迁移 `0006MemberSharing`、`0007EnterpriseTeams`，`dataVersion` 8） |
| `04a40b41` | 与上游差异对照文档 `gmcutUpstreamDiff.md` |
| `a138fa37` | 多实例：令牌续期按成员加数据库行锁（基座 `updateExternalCredential`）；应用暂停事件只记日志、不本地拦截 |
| `9fe44858` | 后台团队管理页去掉消费与限额 |
| `15edb092` | SaaS 部署手册 [docs/gmcut/saasDeploy.md](../docs/gmcut/saasDeploy.md) |
| `a50ab387` | 合入上游重新发布的 v2.1.0（`51faf988`）；gatemux 渠道下关闭站点后台在线更新 |
| `f863ddfc` | 同步流程注意事项（合并中途不要 checkout） |
| `2fdc2eaa` | 新增 gmcut 工作交接文档 |
| `50eb6243` | 更新 gmcut 1.1.0 版本说明并发布 v1.1.0（标签 `v1.1.0`，六个桌面平台产物与 OSS 更新源已核对为 1.1.0） |

已讨论并定论的事：

- **公网收口**：核对后用户决定不改代码，上游多租户的限制已够用（接口默认拒绝、成员对话屏蔽危险工具、内网地址拦截、空间配额）。沙盒、白模建模工具保留，需要时由管理员停用。
- **多实例**：上游已支持（MySQL + 共享 OSS + HAProxy）；gmcut 两处已改完。建议先单实例上线。
- **MCP**：多租户成员不提供 MCP（上游决定）；建议以后由 GateMux 给每个成员提供 MCP。
- **CutSpec**（cutspec.dev，用户自己的视频剪辑 API / MCP）：评估过做成内置工具插件 `packages/tools/cutspec`、服务端调 REST；用户说“先不做吧，cutspec 的接口还在完善中”，等用户再提。CutSpec 会部署国内节点，接口地址要可配置。

## 五、待办（都需要用户先提出或确认）

1. **SaaS 部署上线**（主要是用户操作，按部署手册）：服务器与域名；GateMux 开发者后台登记网页回调地址（约 3 个工作日审核）和安全事件回调地址；签发 `client_secret` 前先向 GateMux 确认不影响已发布桌面端的轮询授权。部署手册未经真机验证，用户第一次部署时有出入要改文档。
2. **核实 `org.role`**：企业管理员登录后接任队长依赖 `owner`、`admin` 两个取值，GateMux 文档只举例了 `member`，未核实。
3. 仍是上游原文、待用户确认是否改的 Toonflow 文案：见 `gmcutUpstreamDiff.md`“四、已知未改的上游 Toonflow 文案”（Agent 默认系统提示词等）。
4. 站点在线更新：gmcut 发布自己的站点包后，把 `utils/multiTenant/sitePackage.ts` 改成 gmcut 的地址，并去掉 `systemUpdate.ts` 里的关闭判断。

## 六、踩过的坑（代码和 git 历史里看不出来）

### 与上游同步

- 流程见 `gmcutUpstreamDiff.md`：在 `sync/upstream-<版本>` 分支合并 `upstream/master`，生成文件取上游后重新生成，跑“合并后必查”。
- **合并中途不要执行 `git checkout`（哪怕是当前分支）、`switch`、`stash`**，会清掉 `MERGE_HEAD`，提交变成单父提交。2026-12-20 就出过一次，推送前用 `git commit-tree` 以同一棵树重建了合并提交。提交后用 `git merge-base --is-ancestor upstream/master HEAD` 核对。
- 上游会挪动已有标签（v2.1.0 被移到新提交），同步标签用 `git fetch upstream --tags --force`。
- 上游新增的写死标识（`local.toonflow.desktop`、`HBAI-Ltd/Toonflow-app`、`toonflow.net` 等）git 不会报冲突，必须用文档里的检索命令前后对比。
- 多租户迁移按名字排序、不允许插队；上游若给账号或团队模块加迁移，要把上游的改名排到 gmcut 的迁移之后。

### 发版（桌面端）

- 本地有上游同名标签（v1.0.x、v2.0.x），不能 `git tag`；用 `git push origin <短SHA>:refs/tags/vX.Y.Z` 推标签触发 Release（完整 SHA 曾连续失败，短 SHA 成功）。
- 发布校验要求标签与构建提交一致：修了 workflow 后重跑旧任务无效；做法是经用户确认后把标签强推到新提交（仅限该版本还没有 Release / OSS 产物时）。
- 发布后核对 `https://gmcut.gatemux.cn/releases/latest/stable-win-x64-update.json` 的版本号（OSS 同步在 GitHub Release 之后）。
- Windows x64“准备 NSIS”偶发失败，重跑可过；Windows ARM64 的 setup-bun 缓存曾缺 bun.exe，已设 `no-cache: true`。
- v1.1.0 发版时 linuxX64 在 `apt-get update` 因 `packages.microsoft.com` 返回 403（临时性问题）失败，其他五个平台正常；重跑失败任务即通过。重跑可用 `gh run rerun <run-id> --failed --repo emmelleai/gmcut`（需要 gh 已登录）或在网页操作。

### GateMux 接入

- `utils/gatemux/mediaProvider.ts` 的 `models` 只能写 JSON 字面量（宿主用 babel 静态解析），引用常量会让整个媒体供应商加载失败，typecheck 查不出；1.0.1 因此出过事故。
- GateMux refresh token 每次续期都轮换，旧值 10 秒后再用视为泄露、整个授权作废；所以续期要按成员加锁（已实现）。
- Seedance 2.5 / 2.5 Flash 实测约束（2026-11-29）：纯文生不能带 `omni_reference_task_type`；edit / extend 必须 `ratio: "adaptive"`，edit 还必须 `duration: -1`；extend 只返回续写段，需自行拼接；参考视频先经 `/storage/upload` 拿 cdn.gatemux.cn 地址。5s 480p edit / extend 约 ¥2.6–2.7 一次，推理约 49 秒，排队时长波动大。
- 企业团队要求：授权记到企业、企业所有者开启“允许应用读取成员信息”、员工同意 `org:profile`，`/v1/account/me` 的 `org` 才有值。

## 七、文档地图

| 文档 | 内容 |
| --- | --- |
| [AGENTS.md](../AGENTS.md) | 全仓开发规范、gmcut 与多租户规范入口、OSS 与数据库保护 |
| [.agent/gatemuxContext.md](gatemuxContext.md) | gmcut 全部决策、GateMux 接入要点、SaaS 方案 A 设计与实现记录、与上游同步记录 |
| [.agent/gmcutUpstreamDiff.md](gmcutUpstreamDiff.md) | gmcut 改过的上游文件、合并方法、合并后必查 |
| [docs/gmcut/saasDeploy.md](../docs/gmcut/saasDeploy.md) | SaaS 部署手册 |
| [.agent/multiTenantContext.md](multiTenantContext.md)、[.agent/multiTenant.md](multiTenant.md) | 上游多租户的需求共识与开发规则（改多租户前必读） |
| `.agent/gmcutHandoff.md` | 本文 |
