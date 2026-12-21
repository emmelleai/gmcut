# gmcut 与上游 Toonflow 的差异对照

合并上游（`upstream/master`，即 HBAI-Ltd/Toonflow-app）前先读这份文档，逐项核对 gmcut 的改动有没有被上游版本覆盖。决策背景与同步流程见 [gatemuxContext.md](gatemuxContext.md) 的“与上游同步”；这里只列“改了哪里、合并时怎么处理”。

- 对照基线：`upstream/master` 的 `51faf988`（上游重新发布的 v2.1.0：画布草稿恢复、团队媒体处理、站点后台更新，2026-12-20 合入 gmcut；上一次基线 `be469d4e`）。上游会挪动已有标签，同步标签用 `git fetch upstream --tags --force`。本地 `master` 分支落后于 `upstream/master`，对比时以 `upstream/master` 为准。
- 截至 `5ccd2741`（2026-12-19）：gmcut 自有提交 27 个，相对基线改动 178 个文件（新增 52、修改 126）。
- 重新列出差异：

```bash
git fetch upstream
git diff --stat $(git merge-base upstream/master gmcut) gmcut
```

- 新增的 gmcut 改动请同步更新本文档；上游代码里的 gmcut 改动尽量带 `gmcut：` 注释，便于冲突时识别。

## 合并时的通用原则

1. 冲突文件按下面各表的“合并时”处理：一般是“上游版本 + 重新补上 gmcut 改动”，不要整文件取上游或整文件取 gmcut。
2. 自动生成的文件不手工合并：`apps/server/src/router.ts`、`apps/web/src/types/components.d.ts`、`bun.lock` 取上游版本，再按“生成文件”一节重新生成并补回 gmcut 的部分。
3. 上游没有冲突、但新增了写死 Toonflow 标识的代码时 git 不会提示，必须跑“合并后必查”的检索。
4. 多租户的数据库改动只能加新迁移。迁移按名字排序执行，且不允许插在已执行的迁移前面（否则启动报“迁移顺序冲突”）。gmcut 已在两个模块里加了迁移：
   - 账号：`packages/multiTenantScaffold/accountTables.ts` 的 `0003ExternalIdentity`；
   - 团队：`packages/multiTenant/projects/groupTables.ts` 的 `0006MemberSharing`、`0007EnterpriseTeams`。

   上游如果给这两个模块新增迁移，在 gmcut 里把上游的新迁移改名，让它排在 gmcut 的迁移之后（例如上游的 `0006Xxx` 改成 `0008Xxx`），并确认表结构没有冲突；`dataVersion` 同样取两边较大值再加一。gmcut 的数据库从没执行过上游这条迁移，改名不影响已有数据。
5. 合并提交之前不要执行 `git checkout`、`git switch`、`git stash` 等会改动工作区状态的命令，切到当前分支也不行：它们会清掉合并状态（`MERGE_HEAD`），之后的提交只剩一个父提交，上游提交不算已合入，下次同步会再次冲突。在 Mac 上测试时直接在已切好的分支上 `bun install`、`bun run routes`、构建和启动。提交前用 `git rev-parse -q --verify MERGE_HEAD` 确认合并状态还在；提交后用 `git merge-base --is-ancestor upstream/master HEAD && echo 已合入` 核对。万一已经提交成了单父提交、还没推送，用同一棵树重建合并提交：

```bash
git commit-tree "$(git rev-parse HEAD^{tree})" -p HEAD^ -p upstream/master -m "<原提交说明>"
```

再把分支指向新提交（`git reset --keep <新提交>`）。已推送的不要改写。

## 一、gmcut 新增的文件

上游没有这些文件，合并不会冲突；但它们依赖上游接口，上游改了被依赖的接口时要跟着改。

| 文件 | 作用 | 依赖的上游接口 |
| --- | --- | --- |
| `apps/server/src/utils/channel/gatemux.ts` | GateMux 渠道实现与能力开关 `gatemuxCapabilities` | `Channel` 接口（`utils/channel/types.ts`） |
| `apps/server/src/utils/gatemux/auth.ts` | 桌面端轮询授权、续期、退出 | `u.conf` 配置项 |
| `apps/server/src/utils/gatemux/models.ts` | GateMux 文本模型目录与供应商注入 | `utils/ai/provider.ts` 的供应商结构 |
| `apps/server/src/utils/gatemux/media.ts`、`mediaProvider.ts` | GateMux 媒体供应商源码与凭证注入 | `packages/providers/types.d.ts` 的 `ProviderDefinition`；`loadMediaProviderSource` |
| `apps/server/src/utils/gatemux/platform.ts` | SaaS 站点的 GateMux 模型服务（`PlatformModels`）与错误提示 | `utils/ai/platformModels.ts` 的 `PlatformModels`；`media/generation.ts` 的 `catalogMediaModel` |
| `apps/server/src/utils/gatemux/webAuth.ts` | SaaS 站点网页登录、令牌续期、企业团队同步 | `utils/multiTenant/accounts.ts` 的 `loginExternalUser`；脚手架账号接口；团队模块 `team.access` 能力的 `syncEnterprise` |
| `apps/server/src/utils/gatemux/securityEvents.ts` | GateMux 安全事件回调 | 同上 |
| `apps/server/src/routes/gatemux/**`、`routes/channel/capabilities.ts` | 上面功能的接口（一个接口一个文件） | 路由生成规则（`core.ts`） |
| `apps/web/src/lib/channel.ts`、`lib/gatemux.ts` | 前端读取渠道能力、GateMux 授权状态 | — |
| `apps/web/src/components/settings/panels/gatemuxAccount/index.vue` | 设置里的“GateMux 账号”面板 | 设置面板注册（`settings/index.vue`） |
| `apps/web/src/components/updateBox/gmcutNotes.ts` | gmcut 更新说明 | 上游 `updateNotes.ts` 的导出结构（`releaseIntro`、`releaseCategories`） |
| `packages/assets/brand.ts` | 品牌与分发配置：名称、官网、仓库、更新源、遥测地址 | — |
| `packages/multiTenant/gatemux/**` | SaaS 站点的 gatemux 模块，提供 `models.catalog` 能力 | 多租户模块脚手架（`createMultiTenantConfig`、`HostModule`） |
| `packages/multiTenantScaffold/host/utils/gatemux/platform.d.ts` | 宿主暴露给模块的 GateMux 模型服务类型 | `host/utils/ai/platformModels.d.ts` |
| `site/index.html`、`site/privacy.html`、`.github/workflows/site.yml` | gmcut 官网，发布到阿里云 OSS | — |
| `docs/gmcut/logo.svg`、`logo1024.png` | gmcut Logo 源文件 | — |
| `docs/gmcut/saasDeploy.md` | SaaS 版部署手册 | 上游多租户的环境变量、驱动配置项、集群配置 |
| `.agent/gatemuxContext.md`、本文档 | 决策与交接说明 | — |

## 二、修改的上游文件

### 1. 品牌与应用身份（Toonflow → gmcut）

改动是把产品名、应用标识、协议、安装路径、仓库地址换成 gmcut 的，不改逻辑。上游改动这些文件时，取上游版本后再把下表的标识替换回来。

| 上游标识 | gmcut 标识 |
| --- | --- |
| 产品名 `Toonflow` | `gmcut`（代码里能读配置的地方改为 `brand.name`） |
| 应用标识 `local.toonflow.desktop` | `cn.gatemux.gmcut` |
| 安装协议 `toonflow://`、注册表 `Software\Classes\toonflow` | `gmcut://`、`Software\Classes\gmcut` |
| 安装包名 `toonflow-<版本>-…`（`.exe`、`.pkg`、`.deb`） | `gmcut-<版本>-…` |
| Linux 路径 `/opt/toonflow`、`/usr/bin/toonflow`、`/var/cache/toonflow`、`toonflow.desktop` | `/opt/gmcut`、`/usr/bin/gmcut`、`/var/cache/gmcut`、`gmcut.desktop` |
| 数据目录 `toonflow/data`、缓存 `~/.cache/toonflow` | `gmcut/data`、`~/.cache/gmcut` |
| 安装目录标记 `toonflow.ini`、注册表值 `toonflowInstallDirectory` | `gmcut.ini`、`gmcutInstallDirectory` |
| 互斥锁、UA、临时文件名（`ToonflowProtocol-`、`ToonflowUpdate`、`toonflowBun`、`ToonflowRuntime`、`toonflowWebView2…`） | 对应的 `Gmcut…`、`gmcut…` |
| 仓库 `HBAI-Ltd/Toonflow-app`、官网 `toonflow.net`、更新源 `api.toonflow.net` | 读 `brand.repository`、`brand.website`、`brand.officialUpdateUrl` |

涉及的文件：

- 桌面安装与原生程序：`apps/desktop/installer/{installer.nsi,webview2.nsh,checkWebView2.cpp,applyLinuxDeb.sh,installLinuxRuntime.sh}`、`apps/desktop/native/{protocolLauncher.cs,runtimeDownloader.cs,runtimeLauncher.swift,startupLauncher.cs,updateHelper.cs}`。
- 桌面打包脚本：`apps/desktop/scripts/{build.ts,packageLinux.ts,packageMacPkg.ts,packageWindows.ts,release.ts}`。
- 桌面运行与更新：`apps/desktop/src/{index.ts,connection.ts,linuxLauncher.ts,protocol.ts,windowsNotification.ts}`、`apps/desktop/src/update/{linuxDebUpdater.ts,macInstaller.ts,macPkgUpdater.ts,packageDownload.ts,windowsUpdater.ts}`；`index.ts` 菜单与窗口标题用 `brand.name`。
- 应用配置：`electrobun.config.ts`（`name`、`identifier`、`urlSchemes`、`release.baseUrl` 的默认仓库）、`appVersion.ts`（开发回退版本 `1.0.0`，gmcut 版本号独立编号）。
- 启动动画与窗口：`packages/startup/assets/startup.json`（title、logo 路径换成 gmcut 图形，用脚本生成，不手改）、`packages/startup/src/windowsSplash.ts`（窗口标题）。
- 图标：`packages/assets/logo.svg`、`logo.ico`、`logo.iconset/*`，整套换成 gmcut 图标；上游改图标时保留 gmcut 版本。
- 依赖：`apps/desktop/package.json`、`apps/server/package.json` 增加 `@toonflow/assets` 依赖（读 `brand.ts`）。
- 服务端文案：`apps/server/src/{remoteConnection.ts,utils/mcp/control.ts,utils/mcp/operations.ts,utils/mcp/tools.ts,utils/mobileLink/index.ts,utils/plugins/development.ts}` 里给用户看的 Toonflow 换成 gmcut；`agent/tools/index.ts` 工具归属名为 gmcut。
- 服务端更新源：`apps/server/src/utils/desktop/index.ts` 的官方与 GitHub 更新源、下载页改读 `brand`。
- 前端文案：`apps/web/index.html`（标题）、`App.vue`、`components/{mobileConnect.vue,settings/panels/about/index.vue,settings/panels/deviceLink/index.vue,settings/panels/mcp/index.vue,settings/panels/personalization/index.vue,settings/panels/pluginMarket/ffmpeg.vue,settings/panels/pluginMarket/mcpServers.vue}`、`lib/{desktopProtocol.ts,mobile.ts}`、`main.ts`、`pages/home/pages/projects/projectCard.vue`；能用 `brand.name`、`brand.website`、`brand.repository` 的地方读配置。
- 站点名回退：`apps/web/src/stores/multiTenant.ts` 的 `brandName` 回退值 `brand.name`，通知标题、助手欢迎语等随之显示 gmcut。
- 更新说明：`apps/web/src/components/updateBox/index.vue` 改为导入 `gmcutNotes.ts`、标题用 `brand.name`。
- 遥测：`apps/web/src/lib/anonymousData.ts` 上报地址读 `brand.telemetryUrl`，留空不上报。
- 多语言字典：`packages/i18n/src/locales/*.json`（22 份）与 `messageSources.json`，只把源码中已改为 gmcut 的文案对应的键和译文里的 Toonflow 换成 gmcut，行数不变。
- 仓库文档：`README.md`（按 gmcut 重写）、`CONTRIBUTING.md`、`CODE_OF_CONDUCT.md`（gmcut 的仓库与反馈入口）；`AGENTS.md` 增加“GateMux 发行版（gmcut）开发规范”一节。

合并时：

- 冲突时保留上游的逻辑改动，把标识换回 gmcut。
- 上游新增的可见 Toonflow 文案按同样规则补改；上游的交流群、商务合作等联系入口按 `community` 能力隐藏（见下节）。
- 字典取上游版本后只同步品牌相关键，不要提交 `extract` 重排后的整文件。

### 2. 渠道与能力开关（隐藏上游的账号、插件市场、社区、广告）

gmcut 默认使用 GateMux 渠道（`TOONFLOW_CHANNEL` 未设置时为 `gatemux`），按渠道能力隐藏上游的 Toonflow 账号、插件市场、社区、广告入口。设置 `TOONFLOW_CHANNEL=toonflow` 可回到上游行为。

| 文件 | gmcut 改动 | 合并时 |
| --- | --- | --- |
| `apps/server/src/utils/channel/types.ts` | 新增 `ChannelCapabilities`（`account`、`pluginMarket`、`community`、`advertisements`、`customProviders`、`gatemuxAuth`） | 上游改 `Channel` 接口时，`channel/gatemux.ts` 要补实现 |
| `apps/server/src/utils/channel/index.ts` | 注册 `gatemux` 渠道、默认渠道改为 `gatemux`，新增 `getChannelInfo()` | 保留 `getEntry` 与默认值 |
| `apps/server/src/utils/multiTenant/systemUpdate.ts` | 站点后台“系统更新”在 gatemux 渠道下直接显示不可用：上游的站点包从 HBAI-Ltd/Toonflow-app 的发布页下载（`sitePackage.ts` 写死地址和 `local.toonflow.desktop` 标识），更新会把站点换成 Toonflow | 保留；gmcut 发布自己的站点包后再把 `sitePackage.ts` 改成 gmcut 的地址并去掉这一判断 |
| `apps/server/src/agent/tools/index.ts` | 插件市场工具按 `pluginMarket` 能力下发 | 上游改工具装配时保留这一判断 |
| `apps/server/src/utils/mcp/tools.ts` | `searchPluginMarket`、`installMarketPlugin` 按 `pluginMarket` 能力注册 | 同上 |
| `apps/web/src/bootstrap/creation.ts` | 启动时读渠道能力（`loadChannelCapabilities`），授权状态后台刷新；成员账号页传 `passwordLogin` | 保留 |
| `apps/web/src/components/settings/index.vue` | 新增“GateMux 账号”面板；按能力隐藏“多租户能力”“账号”页，关闭自定义供应商时模型设置需开发者选项 | 上游新增设置面板时确认是否需要按能力隐藏 |
| `apps/web/src/components/appTitleBar.vue`、`pages/workspace/components/canvasToolButtons.vue` | 交流群、商务合作、问题反馈按 `community` 隐藏 | 保留 |
| `apps/web/src/components/settings/panels/about/index.vue` | 交流群按 `community`、赞助商按 `advertisements` 隐藏 | 保留 |
| `apps/web/src/components/settings/panels/pluginMarket/index.vue` | 关闭插件市场时不显示“发现插件”和我的插件筛选，保留已安装、MCP、FFmpeg、本地模型标签 | 上游新增标签时加进 `visibleTabs` |
| `apps/web/src/components/settings/panels/{languageModel,mediaModel}/index.vue` | Toonflow 官方供应商卡片按 `account` 隐藏 | 保留 |
| `apps/web/src/components/modelLoginGuide.vue`、`modelPopover.vue`、`pages/workspace/index.vue` | 未授权时引导去“GateMux 账号”授权，替代 Toonflow 登录 | 保留 |
| `apps/web/src/pages/hello/index.vue` | 首次启动页改为 GateMux 授权；自定义供应商入口按能力显示 | 保留 |
| `apps/web/src/pages/home/homeAccount.vue`、`pages/home/index.vue`、`pages/home/pages/home/index.vue` | 账号菜单改为 GateMux 账号；社区、广告按能力隐藏 | 保留 |

### 3. GateMux 模型接入（桌面端与 SaaS 共用）

| 文件 | gmcut 改动 | 合并时 |
| --- | --- | --- |
| `apps/server/src/utils/ai/provider.ts` | GateMux 授权后作为账号供应商排在最前，同 ID 的自定义供应商让位 | 上游改 `getProviders` 时保留 |
| `apps/server/src/utils/ai/index.ts` | 读模型列表前刷新 GateMux 模型；未授权时提示“请先授权 GateMux 账号” | 保留 |
| `apps/server/src/utils/media/generation.ts` | 安装并按授权显示 GateMux 媒体供应商；提取 `catalogMediaModel`（SaaS 模型服务复用）；`gatemux` 加入支持 `referenceOrder` 的供应商；调用前注入凭证；多租户下 GateMux 模型按公开价目估价 | 冲突热点，逐段对照 |
| `apps/server/src/utils/media/billing.ts` | 加载供应商时注入 GateMux 凭证 | 保留 |
| `apps/server/src/utils/conf/index.ts` | 配置类型增加 GateMux 凭证与模型缓存 | 保留 |
| `apps/server/src/utils.ts` | 导出 `gatemuxAuth`、`gatemuxWebAuth`、`gatemuxSecurityEvents` | 保留 |

### 4. SaaS 版（多租户站点）

| 文件 | gmcut 改动 | 合并时 |
| --- | --- | --- |
| `apps/server/src/app.ts` | `/api/gatemux/web/events` 按原始请求体解析（验签需要） | 保留，放在 JSON 解析之前 |
| `apps/server/src/utils/multiTenant/accounts.ts` | 新增 `loginExternalUser`；`hostAccess.public` 加入 GateMux 登录、回调、安全事件三个接口 | 保留 |
| `apps/server/src/utils/multiTenant/index.ts` | 开启 GateMux 登录时关闭账号密码注册，会话返回 `gatemuxLogin` | 保留 |
| `apps/server/src/utils/multiTenant/serverSdk.ts` | `moduleImports` 映射 `utils/gatemux/platform` | 保留 |
| `apps/server/src/routes/ai/generate.ts`、`agent/runtime/requests.ts` | 错误码 `GATEMUX_ERROR` 的中文提示原样显示 | 保留 |
| `packages/multiTenantScaffold/accountTables.ts` | 迁移 `0003ExternalIdentity`：外部身份表 `multiTenantExternalIdentity` | 上游新增迁移时按“通用原则”第 4 条改名 |
| `packages/multiTenantScaffold/accounts.ts` | `loginExternal`、`findExternalUser`、`readExternalCredential`、`writeExternalCredential`、`updateExternalCredential`（加锁续期）；`accountTables.ts` 同名的存储方法 | 保留 |
| `packages/multiTenantScaffold/member/index.vue` | 登录页支持外部登录按钮、只允许外部登录、登录失败提示 | 保留 |
| `packages/multiTenantScaffold/member/account.vue` | GateMux 登录的成员不显示“修改密码” | 保留 |
| `apps/web/src/bootstrap/multiTenant.ts`、`stores/multiTenant.ts` | 读取 `gatemuxLogin`、显示 GateMux 登录入口与失败原因 | 保留 |
| `packages/multiTenant/models/multiTenantConfig.ts`、`billing/multiTenantConfig.ts` | `bundle: false`：上游官方模型服务与账务模块不随站点安装（模型由 gatemux 模块提供） | 保留 `false` |
| `packages/multiTenant/projects/groupTables.ts` | 迁移 `0006MemberSharing`（共享标识移到成员记录）、`0007EnterpriseTeams`（企业团队两张表）；`updateSharing`、`canUseSharedProject` 改为按成员；新增 `syncEnterprise`、`enterpriseHint`；企业团队拒绝邀请码加入、退出、移除、转让、解散 | 冲突热点。上游新增迁移时按“通用原则”第 4 条改名 |
| `packages/multiTenant/projects/groups.ts`、`tables.ts`、`index.ts`、`server/team.ts`、`teamAdmin/contract.ts` | 团队页列出所有成员共享的项目；`sharedProjects` 签名改为传成员共享标识列表；导出 `syncEnterprise`；`TeamDashboard` 增加 `enterprise`、`enterpriseHint`，`TeamProject` 增加共享人 | 保留 |
| `packages/multiTenant/projects/member/teamGroups.vue`、`teamProjects.vue`、`teamAdmin/teams.vue` | 去掉统一付费、累计限额、消费统计；企业团队隐藏手动管理入口；每个成员都能共享自己的项目 | 冲突热点，上游改团队页时逐段对照 |
| `packages/multiTenant/projects/multiTenantConfig.ts` | 团队模块 `dataVersion` 从 6 升到 8 | 上游也升版本时取两者较大值再加一，并确认迁移都在 |

### 5. CI 与发布

| 文件 | gmcut 改动 | 合并时 |
| --- | --- | --- |
| `.github/workflows/release.yml` | 名称与产物前缀改为 gmcut；只发桌面版（`target: desktop`、`androidRelease: false`）；不要求多租户站点包；未签名说明与 MIT 署名；发布后用 ossutil 同步到阿里云 OSS（只上传不删除）；去掉上游更新托管网站的上传 | 冲突热点，保留 gmcut 的发布目标与 OSS 同步 |
| `.github/workflows/debug.yml` | 新增 `desktop` 目标；未配置 Apple 证书时不签名；`setup-bun` 不用缓存（修复 Windows ARM64）；站点包构建 `if: false`；产物名改为 gmcut | 保留；SaaS 站点上线时再恢复站点包构建 |

### 6. 生成文件

| 文件 | 处理 |
| --- | --- |
| `apps/server/src/router.ts` | 取上游版本后在 `apps/server` 执行 `bun run routes` 重新生成，会加入 `routes/gatemux/**` 与 `routes/channel/capabilities.ts` |
| `apps/web/src/types/components.d.ts` | 取上游版本后补回 `GatemuxAccount` 一行（或由构建重新生成） |
| `bun.lock` | 取上游版本后执行 `bun install`；确认 `apps/desktop`、`apps/server` 的 `@toonflow/assets` 依赖和 `packages/multiTenant/gatemux` 工作区都在 |

## 三、合并后必查

1. 上游新增的写死标识（桌面端漏改会导致 gmcut 更新、安装失败）。现有代码里已有一些有意保留的结果（Toonflow 渠道与账号、Android、`toonflow://skills` 与 `toonflow://restart` 等内部协议、`apps/updateServer`、`signPath.yml`、多租户部署脚本），所以合并前后各跑一次，只看新增的行：

```bash
git grep -nE "local\.toonflow\.desktop|toonflow://|/opt/toonflow|toonflow-\\\$\{|toonflow\.(ini|pkg|deb)|HBAI-Ltd/Toonflow-app|toonflow\.net" -- apps packages electrobun.config.ts .github > /tmp/toonflowBefore.txt
```

合并后输出到 `/tmp/toonflowAfter.txt`，再对比：

```bash
diff /tmp/toonflowBefore.txt /tmp/toonflowAfter.txt
```

2. 这次合并带进来的文件里的可见 Toonflow 文案（`ORIG_HEAD` 是合并前的 gmcut）：

```bash
git diff --name-only ORIG_HEAD HEAD | xargs git grep -n "Toonflow" --
```

3. 能力开关：上游新增的插件市场、社区、广告、Toonflow 账号入口要按 `channelCapabilities` 隐藏；新增的 Agent / MCP 工具若访问 Toonflow 官方服务，按能力注册。
4. 多租户模块：
   - `packages/multiTenant/models`、`billing` 的 `bundle` 仍为 `false`；
   - `packages/multiTenant/projects` 的 gmcut 迁移和 `dataVersion` 仍在；
   - 上游若改了 `PlatformModels` 接口，`utils/gatemux/platform.ts` 与 `host/utils/gatemux/platform.d.ts` 要跟着改。
5. 重新生成路由、执行 `bun run typecheck` 与构建；桌面端至少跑一次授权、文本生成、媒体生成；多租户跑一次 GateMux 登录。

## 四、已知未改的上游 Toonflow 文案

这些地方仍是上游原文，等确认后再改，合并时不用当成 gmcut 改动：

- Agent 默认系统提示词（`apps/server/src/agent/runtime/prompt.ts` 单机版）仍写“默认使用 Toonflow 模型”与 Toonflow 的费用核对路径。
- 视频节点生成信息里的“Toonflow 任务”、通用设置协作名称说明、文件存储驱动提示词中的 Toonflow 文案。
- `docs/readme/` 多语言 README、`docs/development.md`。
