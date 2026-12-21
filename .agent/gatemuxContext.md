# GateMux 发行版（gmcut）需求共识与交接说明

本文件沉淀 2026-11-23 的需求分析与决策，供后续对话接手 gmcut 相关开发。用户后续明确指令优先；更新本文件时保留未被撤销的决策，不把某次局部任务当成替换整体目标。代码现状以接手时实际读取的仓库为准，本文的“改动点”是计划，不代表已经实现。

## 主旨

本仓库 fork 自 [HBAI-Ltd/Toonflow-app](https://github.com/HBAI-Ltd/Toonflow-app)（`origin` 为 [emmelleai/gmcut](https://github.com/emmelleai/gmcut)，2026-11-28 由 `emmelleai/Toonflow-app` 改名，仍为上游的 GitHub Fork），以 **gmcut** 品牌作为 [GateMux](https://gatemux.cn/llms.txt) 的第三方应用发布：

- 所有模型（文本、图片、视频、音频）使用 GateMux 提供的模型，由用户通过 GateMux 授权后用自己的余额付费。
- 尽可能保持与上游同步：定制优先放在新增文件，经渠道与能力开关切换，少改上游文件。

## 已确定的决策

| # | 事项 | 决定 |
| --- | --- | --- |
| 1 | 首发形态 | 只做桌面客户端（Windows / macOS / Linux）。独立 Web 仅供个人自部署单人使用，不做公网多用户托管。**2026-12-19 起增加 SaaS 版**（见“SaaS 版（方案 A）”），桌面端照旧。 |
| 2 | 授权方式 | 桌面端：GateMux **轮询式 OAuth**（`oauth-polling`），凭证 `pat` 有效 90 天、可续期。SaaS 版：**重定向式 OAuth**（`oauth-redirect`），不用 `pat`。 |
| 3 | 原 Toonflow 平台功能 | 插件市场、作品社区、首页广告与赞助商、Toonflow 账号、钱包、子账号**全部关闭**，不转发给 `api.toonflow.net`。 |
| 4 | 模型范围 | 默认只出现 GateMux 模型；自定义供应商、内置供应商列表、供应商调试、本地 ASR、ComfyUI 等高级入口由服务端能力开关隐藏，**代码保留**，开发者模式可打开。 |
| 5 | 多租户 | 桌面端不启用。SaaS 版以上游 v2.1.0 多租户为底座（见“SaaS 版（方案 A）”与 [multiTenantContext.md](multiTenantContext.md)）。 |
| 6 | 品牌与域名 | 品牌名 `gmcut`，域名 `gmcut.gatemux.cn`。 |
| 7 | 自动更新 | 自行部署 `apps/updateServer`，替换 `api.toonflow.net/web/version/desktopUpdates`。 |
| 8 | 匿名遥测 | 保留，改为上报到 gmcut 自己的服务器，替换 `api.toonflow.net/web/telemetry/report`。 |
| 9 | 开源 | gmcut 开源，许可沿用 MIT；gmcut 名称与 logo 保留权利，官方安装包只由用户发布。必须确保开源不泄露 GateMux 相关源码或认证信息（见“开源防泄露规则”）。 |
| 10 | 产品定位 | gmcut 的主要目的是做 **GateMux 生态的标杆应用**，不以自身营收为主要目标（见“定位与成功标准”）。 |

（以下为 2026-11 的原始理由，上游 v2.1.0 多租户已补上鉴权、分域设置与高危工具屏蔽，SaaS 版据此重新评估。）不做桌面以外形态的原因：standalone server 无鉴权（上游明确不建议公开主端口），`settings.json` 与账号 token 全局唯一，工作区共享 `data/workspaces`，插件、Agent、供应商源码在服务端无沙箱执行。公网多用户 Web 等同重启多租户方向，与决策 5 冲突。

## 定位与成功标准

2026-11-26 用户确定：gmcut 是 GateMux 生态的标杆应用。它的价值不只在应用本身，还在于为平台证明了什么、沉淀了什么；即使将来被其他产品取代，接入范例、平台改进与用户仍然保留。

### 成功标准

不以 gmcut 自身营收衡量（平台自有应用本身没有分成），按以下生态指标衡量：

| 维度 | 指标 |
| --- | --- |
| 拉动平台消耗 | 经 gmcut 产生的媒体生成消耗（图片、视频、语音），以 GateMux 归因用量为准 |
| 带来新用户 | 因 gmcut 新注册 GateMux 的用户数，及其后续是否使用其他应用 |
| 用户活跃 | 每周活跃创作者数、完成完整一集的用户数 |
| 参考价值 | 参考 gmcut 接入 GateMux 的开发者数量，开源仓库的 star 与 fork |
| 宣传素材 | 用 gmcut 制作、可公开展示的短剧作品 |

### 由定位带来的开发要求

1. **接入代码本身就是产品。** 轮询授权、续期、错误处理、fal 队列提交与恢复、余额与费用显示等 GateMux 相关代码，要写得清晰、带必要注释、边界集中，便于其他开发者参考或单独复用。优先级高于在 gmcut 中增加创作功能。
2. **展示 GateMux 的特色能力**：一个账号与余额使用全部模型、无需配置 API Key；生成前显示预估费用、生成后显示实际花费；月度上限与余额不足时给出友好提示和充值引导；在合适处使用多上游路由、结果缓存（`gatemux_cache`）与 GateMux MCP。
3. **质量门槛高。** 标杆应用代表平台形象：崩溃、含糊的报错、不清楚的扣费都会被算到 GateMux 头上，错误路径与提示须完整。
4. **自用验证。** 每个实施阶段完成后，都要用 gmcut 真实制作一段或一集短剧，记录卡点、费用与体验问题，再进入下一阶段。
5. **反馈平台缺口。** 开发与自用中发现的平台问题整理后反馈给 GateMux。已发现：
   - 模型目录没有时长、分辨率、生成模式等参数定义，每个应用只能自行维护；
   - `/v1/billing/credential/*` 不支持用户授权得到的 `pat`；
   - 安全事件回调要求公网 HTTPS，桌面应用无法接收。

### 待评估：向上游贡献 GateMux 供应商

除 gmcut 外，可考虑把 GateMux 作为可选供应商贡献给上游 Toonflow，让所有 Toonflow 用户都能选用 GateMux，扩大生态覆盖，也缩小 gmcut 与上游的差异。

- GateMux 供应商源码按可同时用于 gmcut 与上游的形式编写，不依赖 gmcut 专有代码。
- 风险：上游有自己的“Toonflow 官方模型平台”，未必接受竞争渠道。需要用户先与上游沟通；未获用户明确要求前，不向上游提交任何内容。

## GateMux 接入要点

来源：`llms.txt` 及其子文档 developer-quickstart、oauth-polling、oauth-redirect、scopes、app-review、errors、attribution、openai-compat、api-reference、billing-api、security-events、routing、pricing-tiers、revenue-share、models、`rest.gatemux.cn/catalog/models`。部分内容经抓取工具转述，编码前对照原文核实字段。

### 地址与协议

- REST 根地址 `https://rest.gatemux.cn`；文本 `POST /v1/chat/completions`（OpenAI 兼容）、`/v1/messages`（Anthropic 兼容）、`/v1/responses`。
- 图片同步 `POST /v1/images/generations`（最长等 120 秒，超时 504 但任务可能继续计费）。
- 媒体异步走 fal 队列：提交 `POST /{model_id}` → 返回 `request_id`、`status_url`、`response_url`、`cancel_url`（按返回值使用）→ 状态 `GET /{model_id}/requests/{request_id}/status`（`IN_QUEUE` → `IN_PROGRESS` → `COMPLETED`）→ 结果 `GET /{model_id}/requests/{request_id}`（图片 `images[].url`，视频 `video.url`，链接可能很快过期）→ 取消 `PUT .../cancel`（仅 `IN_QUEUE` 可取消并全额退款）。上传 `POST /storage/upload`（20 MiB，需 `files:write`）。
- 语音合成 `POST /v1/audio/speech`（`input` ≤ 600 字）；识别 `POST /v1/audio/transcriptions`（≤ 10 MB、≤ 3 分钟）。
- 模型列表 `GET /v1/models`（字段含 `protocols`，非对话模型为空数组）；目录 `GET /catalog/models`（含 `pricing`、`pricing_tier`、`capabilities`）。**目录不提供时长、分辨率、生成模式等参数 schema**，只在 `description` 和定价键中体现；精确参数可经 MCP `get_model_schema` 查询，否则需在供应商源码中维护。
- 模型 ID 形如 `gatemux/<name>`，推荐使用多上游逻辑 ID（自动路由与故障切换）；`:provider` 后缀锁定上游会放弃切换。

### 轮询授权

1. `POST /v1/oauth/authorize`（无需认证）：`client_id`（`app_…`）、`code_challenge`、`code_challenge_method: "S256"`、`scope`（数组）、可选 `device_id`、`device_name`。返回 `code`（`dac_…`，10 分钟有效）、`verification_url`（主站页面）、`interval`（秒）。
2. 打开 `verification_url`，按 `interval` 轮询 `POST /v1/oauth/token`，体 `{code, code_verifier}`：`428 authorization_pending` 继续；`200` 返回 `pat`（只返回一次）、`scopes`、`expires_at`、`app_id`；`400 invalid_grant` / `app_unavailable` 需重新发起。批准后 verifier 错一次即作废。
3. 调用时 `Authorization: Key pat-gatemux-…`（或 `Bearer`）。
4. 续期 `POST /v1/oauth/renew`（携带旧凭证，仅到期前 30 天内；旧凭证立即作废，返回新凭证）。错误 `renew_too_early`、`credential_expired`。
5. 退出 `POST /v1/oauth/revoke`。用户也可在 GateMux 控制台“设备”页撤销。
6. 限流：每 IP 每分钟 10 次 authorize；每应用最多 100 个待批准。
7. 文档建议把 `pat` 存入系统钥匙串；阶段 2 采用配置文件中 `settings` 之外的独立项 `gatemuxCredential`（`settings.json`，`0o600`），不随设置接口下发前端。改为系统钥匙串列为后续优化。
8. 2026-11-27 实测补充（文档未写明）：撤销为 `POST /v1/oauth/revoke`，JSON 体 `{"token": pat}`，成功返回 `{"status":"revoked","revoked":[...]}`；续期在 `Authorization` 头携带旧凭证（`Key` 与 `Bearer` 均可）；错误统一为 `{"error":{"message","type","code"}}`，缺少 Authorization 头时为 `{"detail": ...}`。令牌接口 200 响应已在 2026-11-27 真实授权中验证（`pat`、`expires_at` 按 Unix 秒解析正确，有效期 90 天）；续期 200 响应要到期前 30 天内才能实测，届时再核对。

### gmcut 应用信息

- `app_id`：`app_6192bdd29fa6870a`（公开标识，草稿状态）。服务端默认使用它，启动或构建时可用环境变量 `GATEMUX_APP_ID` 覆盖，用于区分测试应用与正式应用。
- 申请的权限：`models:read`、`responses:create`、`media:create`、`files:write`、`account:read`、`billing:read`；不申请 `workflow:create`、`openid`、`email`。实际授予范围为申请范围与应用登记范围的交集。
- 不申请 `client_secret`；回调地址、可嵌入站点、可信出口 IP 均留空（桌面应用出口 IP 不固定，填写会导致所有调用被拒绝）。

### 权限（scope）与计费

| scope | 用途 | gmcut 是否需要 |
| --- | --- | --- |
| `models:read` | `/v1/models` | 需要 |
| `responses:create` | 文本对话（付费） | 需要 |
| `media:create` | 图片、视频、fal 队列、媒体任务（付费） | 需要 |
| `files:write` | `/storage/upload` 上传参考素材 | 需要（参考图、首尾帧） |
| `account:read` | `/v1/account/me` 身份字段 | 需要 |
| `billing:read` | 余额（`/v1/account/me` 的 `wallet.balance`）、`/v1/billing/usage`、`/v1/billing/transactions`（仅本应用数据） | 需要（余额与用量显示） |
| `workflow:create`、`openid`、`email` | 工作流、OIDC 登录 | 暂不需要 |

- 语音合成、识别所需 scope 文档未单列，编码前核实。
- 余额没有单独接口，读 `/v1/account/me` 的 `wallet`。`/v1/billing/credential/*` 只接受 `sk-` 服务端密钥，**不能用 pat**。
- 用户自付：扣用户余额，用量按凭证中绑定的 `app_id` 归因（请求头里的 app id 会被忽略）。文本后付费，图片、视频先预占再结算。
- 用户默认每应用月度上限（¥50 / $10），触发 `429 budget_exceeded`（`window: app_monthly`，带 `reset_at`），应提示用户到控制台调整，不要重试。
- 分成：自 2026-09-08 起文本模型按成本价出售，文本用量没有分成；媒体与语音仍有分成。平台自有应用无分成。

### 错误处理（调用侧）

- 统一格式 `{"error": {"message", "type", "code"}}`，按 `code` 分支。
- `401 credential_invalid`：凭证撤销、过期或应用停用，清除本地凭证并引导重新授权。
- `403 scope_denied`（含 `required_scope`）、`403 model_not_allowed`（应用登记的模型白名单之外）。
- `402 insufficient_balance`：引导充值。
- `429 budget_exceeded`、`429 app_rate_limited`、`429 gateway_busy`：按 `Retry-After` 或 `reset_at` 提示。
- `503 upstream_unavailable`：平台侧问题，不当作余额不足。
- 安全事件回调（`grant.revoked` 等）需要公网 HTTPS 地址，桌面端无法接收，依赖下一次调用返回 401 处理。

### 审核与上架

- 前置：运营开通开放平台（未开通时 `/v1/oauth/*` 返回 404）；开发者主体完成实名或企业认证。
- 草稿应用只能由开发者成员和测试用户（最多 100 人）授权，可用于自测。
- 申请了付费 scope，属于最高审核级别：需在“主体设置 → 域名验证”中为官网域名添加 DNS TXT 记录。`gmcut.gatemux.cn` 是 `gatemux.cn` 的子域，**需要能控制 `gatemux.cn` 的 DNS**；审核还会确认用户能看到费用、有收费提示。
- 提交材料：名称（不得冒充平台或知名品牌）、描述与分类、隐私政策 URL（说明如何处理经 GateMux 获取的用户内容，同时说明遥测）、可验证入口（测试账号或下载/演示地址）、每个 scope 的一句话理由。
- 审核约 3 个工作日；名称、类型、回调地址变更或扩大 scope 需重审。

## 现有代码链路与改动点

### 可复用的扩展点

- 渠道：[apps/server/src/utils/channel/index.ts](../apps/server/src/utils/channel/index.ts) 按 `TOONFLOW_CHANNEL` 选择实现，目前只有 [toonflow.ts](../apps/server/src/utils/channel/toonflow.ts)；接口见 [types.ts](../apps/server/src/utils/channel/types.ts)。对应路由在 `apps/server/src/routes/channel/{user,wallet,subAccounts,account,plugin,community,model,provider}/`。
- 账号供应商：[account/install.ts](../apps/server/src/routes/providers/account/install.ts) → `installAccountProvider`（[utils/media/provider.ts](../apps/server/src/utils/media/provider.ts)），把渠道下发的媒体源码写成 `toonflow.ts`；文本供应商由 `accountProviderSchema` / `getAccountProvider`（[utils/ai/provider.ts](../apps/server/src/utils/ai/provider.ts)）注入，排在自定义供应商之前。账号 id 与文件名写死为 `toonflow`。
- 媒体供应商接口：[packages/providers/types.d.ts](../packages/providers/types.d.ts) 的 `ProviderDefinition`（`generateImage/Video/Audio`、`saveTaskData` + `resumeTask`、`getPrice`、`getBalance`），源码在 `node:vm` 中执行。
- 文本模型经 pi-ai 以 `openai-completions` 调用，GateMux 原生兼容。

### 新增文件（不与上游冲突）

| 改动 | 说明 |
| --- | --- |
| `apps/server/src/utils/channel/gatemux.ts` | 实现 `Channel`：`getProviderSource` 返回本地打包的文本与媒体源码，`getVendors` 只返回 GateMux；登录、钱包、插件市场、社区、广告等方法抛出“不支持”。在 `channel/index.ts` 注册一行。 |
| GateMux 授权路由 | 发起授权、轮询状态、续期、退出，服务端完成 PKCE，凭证只留后端。按“一个接口一个文件”放在新目录，新增后执行 `bun run routes`。 |
| GateMux 媒体供应商源码 | fal 队列提交 → `saveTaskData` 保存 `request_id` → 轮询 → `resumeTask` 恢复 → 取消；参考素材经 `/storage/upload`；语音合成走 `/v1/audio/speech`；`getBalance` 读 `/v1/account/me`；`getPrice` 读目录定价（注意峰谷 `pricing_tier`）。模型参数（模式、时长、分辨率）在源码中维护。 |
| GateMux 文本供应商配置 | `apiUrl=https://rest.gatemux.cn/v1`，模型取 `/v1/models` 中 `protocols` 含 `openai-completions` 的项。 |
| 渠道能力开关 | 服务端下发 `capabilities`，前端据此隐藏入口。 |

账号供应商的内部 id 暂沿用 `toonflow`（界面显示 GateMux），避免改动 `accountProviderSchema`、`installAccountProvider` 中写死的 id 与文件名；需要改名时再评估上游冲突。

### 需要修改的上游文件（冲突热点，保持小 diff）

| 位置 | 改动 |
| --- | --- |
| `apps/web/src/components/settings/panels/account/`、`apps/web/src/pages/home/homeAccount.vue`、`apps/web/src/pages/hello/index.vue`、`apps/web/src/components/settings/toonflowProviderCard.vue`、`apps/web/src/components/modelLoginGuide.vue` | 登录改为“使用 GateMux 授权”，钱包与充值改为跳转 GateMux 控制台，显示余额。 |
| `settings/panels/pluginMarket/`、`pages/home/pages/explore/`、首页广告与赞助商 | 按能力开关隐藏。 |
| [apps/server/src/agent/tools/pluginMarket.ts](../apps/server/src/agent/tools/pluginMarket.ts)、`packages/tools/pluginDeveloper` 的上传部分 | 按能力开关禁用，避免 Agent 绕过界面访问插件市场。 |
| `settings/panels/languageModel/`、`mediaModel/`、`developer/` | 自定义供应商、内置供应商列表、调试入口按开关隐藏。 |
| [apps/server/src/utils/desktop/index.ts](../apps/server/src/utils/desktop/index.ts)、[apps/desktop/src/update/linuxDebUpdater.ts](../apps/desktop/src/update/linuxDebUpdater.ts) | 更新地址改为由渠道配置提供。 |
| [apps/web/src/lib/anonymousData.ts](../apps/web/src/lib/anonymousData.ts) | 遥测地址改为由渠道配置提供，用户隐私开关不变。 |
| [electrobun.config.ts](../electrobun.config.ts)、[apps/desktop/src/protocol.ts](../apps/desktop/src/protocol.ts) | 名称 `gmcut`、identifier（建议 `cn.gatemux.gmcut`）、安装协议（建议 `gmcut://`），避免与上游 Toonflow 同机冲突。 |
| `apps/web/src/App.vue`、`settings/panels/about/`、README、图标 | 品牌替换，保留 MIT 许可与原项目署名。 |
| `.github/workflows/release.yml`、`signPath.yml` | 换成 gmcut 的发布目标与签名证书。 |

地址、协议名、能力开关统一由渠道配置提供，上游代码只改为“读取配置”。这类通用化改动可考虑回馈上游，进一步缩小 fork 差异。

### 服务端（gmcut.gatemux.cn）

2026-11-28 决定：不使用云服务器与 `apps/updateServer`，改用阿里云 OSS（北京，`cn-beijing`）+ CDN 托管，域名 `gmcut.gatemux.cn`（`gatemux.cn` 已备案）。

- 官网：`site/` 下的静态页面（`index.html` 下载页、`privacy.html` 隐私政策，以 GateMux 名义，联系方式用 GitHub），由 `.github/workflows/site.yml` 在 `site/**` 变更时上传到 Bucket 根目录。下载页读取 `releases/latest/stable-win-x64-update.json` 的版本号拼出安装包地址，读取失败时链接到 GitHub Releases。
- 下载与更新：`release.yml` 发布到 GitHub 后，用 ossutil 2.1.2（固定 SHA-256）把全部产物上传到 `releases/v<版本>/`（长期缓存）与 `releases/latest/`（`Cache-Control: no-cache`，更新清单最后上传）。`brand.officialUpdateUrl` 为 `https://gmcut.gatemux.cn/releases/latest`，GitHub 源保留为备用；增量补丁基线（`electrobun.config.ts` 的 `release.baseUrl`）仍取 GitHub。
- 配置：仓库 Secrets `OSS_ACCESS_KEY_ID`、`OSS_ACCESS_KEY_SECRET`（RAM 子账号，仅授予该 Bucket 的上传权限，不授予删除），Variables `OSS_REGION`、`OSS_BUCKET`；未配置时两个工作流报错。CDN 缓存策略需遵循源站 `Cache-Control`。
- 只上传、覆盖，不删除 OSS 对象；`releases/latest/` 中旧版本的补丁文件会累积，清理须按仓库规则先经用户确认。
- 遥测：`telemetryUrl` 留空，不上报，不需要接收端。

## 实施阶段

每阶段完成并验证后停止，等待用户确认再进入下一阶段。阶段 2 起，验证除类型检查、构建外，还包括按“定位与成功标准”的自用验证；阶段 2（授权）与阶段 4（媒体供应商）按可复用的参考实现标准编写。

| 阶段 | 内容 |
| --- | --- |
| 0 | 添加 `upstream` 远端，建立长期定制分支；本文件即阶段 0 产出。 |
| 1 | GateMux 渠道骨架与能力开关，隐藏已关闭的功能入口。 |
| 2 | 轮询授权：授权、轮询、续期、退出、错误提示，替换账号登录界面。 |
| 3 | 文本模型接入（账号供应商），Agent 与文本节点可用。 |
| 4 | 媒体供应商源码：图片、视频、语音合成，余额与价格。 |
| 5 | 品牌、identifier、协议、更新与遥测地址、发布流水线与签名。 |
| 6 | 上架材料与审核（用户线下操作为主）。 |

### 阶段 5 拆分（2026-11-28）

桌面应用内部身份改名涉及原生辅助程序、NSIS 安装脚本、Linux 安装路径、注册表与 CI，无法在本地全部构建验证，因此拆为两步：

- **5a（已实现）**：
  - 品牌与分发配置统一在 [packages/assets/brand.ts](../packages/assets/brand.ts)（产品名 `gmcut`、官网、仓库、更新源、遥测地址），服务端、桌面端、Web 都从这里读取。
  - 两个桌面更新源（官方源、GitHub 源）最初都指向 gmcut 仓库的 GitHub Releases；1.0.0 之后官方源改为阿里云 OSS，见上方“服务端”。
  - 遥测上报地址 `telemetryUrl` 留空即不上报，不再发送到上游。
  - 关键位置品牌替换：页面标题、桌面窗口与菜单标题、首次启动页、首页侧栏、关于页、GitHub 链接、更新失败提示的官网链接；Web 的 `logo.svg` 换成单色字形，桌面图标（`logo.ico`、`logo.iconset`）换成完整彩色图标。提示文案中提到的 Toonflow 暂不改，以减少与上游冲突。关于页的上游交流群按 `community` 能力隐藏。
  - 默认渠道改为 `gatemux`；开发时设置 `TOONFLOW_CHANNEL=toonflow` 可回到上游行为。
  - 增量补丁基线的默认仓库改为 `emmelleai/gmcut`。
- **5b（2026-11-28 已改代码，待 GitHub Actions 多平台构建验证）**：
  - 应用身份：名称 `gmcut`、identifier `cn.gatemux.gmcut`、安装协议 `gmcut://`、独立版本号从 `1.0.0` 开始；安装包 `gmcut-版本-…`，Linux 包名 `gmcut`、安装在 `/opt/gmcut`，Windows 注册表与 `gmcut.ini`、互斥锁名、数据目录 `gmcut/data`、原生辅助程序与安装器文案均改为 gmcut。内部名称（`TOONFLOW_*` 环境变量、`@toonflow/*` 包、`x-toonflow-*` 请求头、`toonflow:` 页面事件、`toonflowSaveFile` 等）保持不变，以减少与上游的冲突。
  - 只发布桌面版：调试工作流新增 `desktop` 目标（六个桌面平台，不含 Android），发布工作流使用它；Android 代码保留但不改名、不发布（`toonflow://restart`、`toonflow://save` 仅 Android 使用）。
  - 发布工作流只发布到 gmcut 仓库的 GitHub Releases，已移除上游的 `TFROUTER_UPLOAD_*` 上传；发布说明改为 gmcut 并注明未签名。
  - macOS：配置了 `MACOS_CERTIFICATE_BASE64` 等签名 Secret 才签名与公证，未配置时构建未签名包。
  - 品牌补充（5b 之后）：原生启动画面 `packages/startup/assets/startup.json` 保留上游 Lottie 的分段与动效，仅替换为 gmcut 图形与 Liberation Sans Bold（OFL）转出的 gmcut 字形轮廓；首次弹窗标题用 `brand.name`，正文改读 `apps/web/src/components/updateBox/gmcutNotes.ts`（上游 `updateNotes.ts` 不改，便于同步；v2.0.12 起上游弹窗改为 `updateBox/` 目录）；界面与 MCP 中可见的 Toonflow 文案改为 gmcut，并同步重命名 `packages/i18n` 字典键及 22 种语言译文中的品牌名；工作区帮助中的上游反馈表、交流群、商务合作与设置中的多租户页随 `community` 能力隐藏。保留不改：仅 Toonflow 渠道或多租户可见的文案、插件格式名（如“Toonflow 节点”）、`packages/mcp` 文案（该文件本地有权限位变更）。同步上游后若出现新的 Toonflow 可见文案，按同样方式处理。
  - 尚未处理：上游的 `signPath.yml` 仍指向上游的 SignPath 配置，申请到 gmcut 自己的 SignPath 后再替换；Windows 代码签名。
- **5b 原计划范围（供核对）**：应用名与 identifier（建议 `cn.gatemux.gmcut`）、安装协议名（建议 `gmcut://`，含 Windows 注册表、Linux `.desktop`、macOS URL Scheme）、安装包与安装路径（`/opt/toonflow`、NSIS、PKG、`.deb` 文件名）、原生辅助程序中的名称、数据目录名、Windows 通知注册名、启动画面；发布流水线改为发布到 gmcut 仓库的 GitHub Releases，移除上游的 `TFROUTER_UPLOAD_*` 上传；代码签名（SignPath 申请通过后接入，macOS 需 Apple 开发者账号）。

## 许可与品牌合规

2026-11-24 分析结论，非法律意见；正式商用前建议请律师复核。

### 源码许可

- [LICENSE](../LICENSE) 为 MIT（Copyright (c) 2026 HBAI-Ltd；README 署名北京爱阿科技有限公司），允许商业使用、修改、分发、再许可与销售，修改部分无须开源。本仓库历史自 2026-09-21 的 v2.0.0 起即为 MIT。
- 唯一硬性义务：在软件副本中保留原版权声明与许可文本。做法：保留原 `LICENSE`，可追加 gmcut 自己的版权行（覆盖修改部分）；在安装包或“关于”页附“基于 Toonflow（MIT）开发”的说明及原许可全文。

### 品牌

- MIT 只授权代码版权，不授权商标；不得把“Toonflow”名称和 logo 用作 gmcut 的品牌，也没有义务保留。品牌须全部替换为 gmcut（logo 见 `packages/assets`、`docs/images/logo.png`），与阶段 5 一致。
- 可以如实说明“基于开源项目 Toonflow”，但不得暗示 gmcut 是官方版本或获得上游认可（上游 README 提到“官方授权的 Toonflow 商用镜像”，说明上游把品牌视为需授权资产）。
- GateMux 审核规定应用名称不得冒充知名品牌，沿用 Toonflow 名称可能被驳回。

### 第三方素材与依赖

- 3D 预演（[trumanMap/readme.md](../packages/nodes/trumanMap/readme.md)）：本地素材为原创程序化几何；AI 部分派生自 Holodeck（MIT），示例数据 CC0；人物动作来自 Quaternius（CC0）；SunCalc 为 BSD-2。均可商用，需保留对应声明。
- ThorVG、RapidJSON（`packages/startup/assets/license.txt`）为 MIT；Element Plus 许可见 `packages/i18n/src/elementPlus/license.txt`。
- 待核实：全部 npm 依赖的许可（安装依赖后生成清单，重点排查 GPL / AGPL）；按需下载的 FFmpeg 构建许可（部分构建为 GPL，若 gmcut 自行分发需遵守相应义务）。

### 风险与约束

1. **上游再次变更许可**：上游历史上从 AGPL-3.0（v1.0.8 前）改为 Apache-2.0 加附加协议（v1.0.8～v1.1.8），再改为 MIT。已按 MIT 发布的版本授权不可撤回，但若上游后续版本改为更严格的许可，合并之后的代码即受新条款约束。**每次合并上游前，先检查 `LICENSE` 与 README 许可段落是否变化；若有变化，停在最后一个 MIT 版本并重新评估。**
2. 不可沿用的上游资源：SignPath 免费代码签名（属于上游开源项目，gmcut 需自备证书）、README 中的赞助商与合作伙伴标识、上游教程文档与演示视频、插件市场中第三方作者的插件。
3. README 需为 gmcut 重写，移除上游品牌、赞助商推广与 Toonflow 链接，保留来源与许可说明。

## 开源防泄露规则

gmcut 开源后，仓库内容和完整 Git 历史都会公开。以下规则在开发、提交和发布时必须遵守；一旦误提交，仅删除文件不够，须立即作废对应凭证并清理历史。

### 2026-11-24 现状核查

- Git 历史中未发现 `sk-gatemux`、`pat-gatemux`、`rt-gatemux`、`app_…`、`client_secret` 或私钥内容。
- `.gitignore` 已忽略 `/data/`（含 `settings.json`）、`.env`、`.env.*`、`*.p12`、`*.pfx`、`*.p8`、钥匙串文件、`.claude`、`apps/updateServer/public` 与 `releases`；`.claude/settings.local.json` 未被跟踪。
- 匿名遥测只上报计数、版本、平台和画布节点类型统计，不含密钥、提示词或文件内容。
- CI 只在手动触发、推送 tag 或推送 `develop` 时运行，未使用 `pull_request_target`，凭证均来自 GitHub Actions secrets。

### 禁止进入仓库的内容

| 类别 | 内容 | 正确存放 |
| --- | --- | --- |
| GateMux 凭证 | `sk-gatemux-…` 服务端密钥、用户 `pat-gatemux-…`、`rt-gatemux-…`、测试账号密码 | 开发自测用本机 `data/settings.json` 或 `.env`（均已忽略），不写进代码、文档、截图或 issue |
| 应用密钥 | `client_secret` | gmcut 使用公开客户端（PKCE），**不申请 `client_secret`** |
| GateMux 非公开资料 | GateMux 平台自身源码、内部接口与管理端地址、未公开的价格或协议、运营联系方式、开发者门户截图中的敏感字段 | 不进入仓库；`.agent` 文档只引用公开文档（`llms.txt` 及其公开子文档） |
| 发布与运维凭证 | 代码签名证书、Apple 公证密钥、更新服务器上传凭证、遥测接收端凭证、服务器部署配置 | GitHub Actions secrets 或服务器本地；上游的 `TFROUTER_UPLOAD_*`、`SIGNPATH_API_TOKEN` 等需换成 gmcut 自己的 secrets |

`app_id` 会出现在授权请求中，本身是公开标识，可以写进配置；仍建议通过构建配置注入，便于区分测试应用与正式应用。

### 运行时凭证保护（实现阶段 2～4 时落实）

- **`pat` 不随设置下发前端。** 现有 `GET /api/settings/get` 会把整个 `settings`（包括 `toonflowAccount.token` 和自定义供应商的 `apiKey`）返回给网页，而节点插件代码也运行在同一页面里，可以读到这些内容。GateMux `pat` 必须存放在 `settings` 之外的独立配置项（或系统钥匙串）中，只在服务端读取；前端只拿到授权状态、到期时间和已授予的 scope。
- `pat` 只放在 `Authorization` 请求头中，不放进 URL、查询参数、日志、遥测、错误信息或画布 / 工作区文件；供应商报错统一经 `tool.errorMessage` 脱敏。
- 阶段 4 实现：GateMux 媒体供应商是标准供应商源码 [mediaProvider.ts](../apps/server/src/utils/gatemux/mediaProvider.ts)（ID `gatemux`），可在其他 Toonflow 中单独安装并填写 API Key。gmcut 在 GateMux 渠道下读取媒体模型列表时，把它安装到数据目录 `providers/gatemux.ts`（带内置标记，版本变化时更新，不覆盖用户自建的同名文件），加载时由服务端注入 `pat`（`withMediaCredential`），未授权时隐藏其模型。第一批模型：Seedream 5.0 Flash、Seedream 5.5、Seedance 2.0 Mini、Seedance 2.5、Wan 3.0、DeepSeek TTS；参数取自 `https://rest.gatemux.cn/catalog/models/{模型 ID}` 的 `input_schema`。Seedream 参考图以 data URI 传入；视频模型实测要求参考素材为公开 HTTPS 地址（Wan 3.0 返回 422 `media URLs must be public HTTPS URLs.`），改为先上传到 `POST /storage/upload`（multipart 字段 `file`，字段名与响应格式文档未公开，以实测为准）；视频与音频参考暂未接入（2026-11-29 补充：Seedance 2.5 与新增的 Seedance 2.5 Flash 支持 1 段参考视频，模型表单 `videoTask` 选择编辑、延长或作为参考，见下条）。价格实时读取目录定价（含低峰倍率），Seedance 按 token 公式估算。已知限制：取消任务只停止本地等待，不调用 GateMux 的取消接口（宿主取消后供应商的请求信号已失效）。
- 2026-11-29 视频编辑与延长（供应商版本 1.1.0）：实测得出目录未写明的约束——纯文生不能带 `omni_reference_task_type`（否则返回 INTERNAL_ERROR）；编辑与延长要求 `ratio: "adaptive"`，编辑还要求 `duration: -1`（时长跟随原视频）；延长只返回续写的新片段，不含原片，成片需另行拼接。参考视频以 `{type: "video_url", role: "reference_video"}` 放入 content，先上传到 `/storage/upload`。计费按 `price_cny_per_mtoken_with_video`，token 同时计入参考视频时长（5 秒 480p 编辑约 93k、延长约 96k token，约 ¥2.6/次）；估价按（参考视频时长 + 输出时长）计算，参考视频时长未知时不显示价格。耗时：编辑、延长约 70 秒，文生同日排队曾达 21 分钟。“作为参考”模式与音频参考尚未实测。
- 2026-12-10 新增 HappyWan、HappyWan Prime（供应商版本 1.2.0，未实测）：请求格式同 Wan 3.0（`media` 列表，参考视频为 `reference_video`），参考视频用途写入 `reference_task_type`，编辑与延长的约束与 Seedance 相同（目录已写明）；仅有参考图时传 `reference`，纯文生与首尾帧不传。时长 2～45 秒。按秒计费，参考视频另按 `price_cny_input_by_resolution` 计入时长（Prime 为输出价的 60%）。参考音频暂未接入。
- GateMux MCP 自动配置时，在建立连接时注入 `Authorization`，不把 `pat` 写进 `mcpServers` 配置（该配置会经 MCP 列表接口返回前端）。
- 退出登录时调用 `POST /v1/oauth/revoke` 并删除本地凭证；收到 401 时清除本地凭证。
- 阶段 3 实现：GateMux 文本供应商（ID `gatemux`）只在服务端由 `getConfiguredProviders()` 注入，`apiKey` 即 `pat`，前端经 `/api/ai/models` 只拿到模型 ID 与名称。模型列表取自 `/v1/models` 中 `protocols` 含 `openai-completions` 的项，缓存在配置项 `gatemuxModels`（10 分钟，按调用刷新）。读取模型、账号信息时遇到 401 会清除凭证；对话过程中模型请求返回的 401 由 SDK 报错给用户，暂不自动清除，下次读取模型或账号时再清除。

### 发布前检查（人工执行，不新增检查脚本）

1. 提交前查看 diff，确认没有上述禁止内容。
2. 首次公开仓库前，再次搜索全部 Git 历史中的 GateMux 凭证前缀和私钥标记。
3. 截图、录屏、issue 和文档示例中的凭证一律打码或使用占位符。
4. 若发生泄露：立即在 GateMux 控制台撤销对应凭证或轮换密钥，再清理 Git 历史；只删文件不能撤回已公开的内容。

## SaaS 版（方案 A）

2026-12-19 用户确定，设计阶段，尚未开发。

### 已确定

| 事项 | 决定 |
| --- | --- |
| 形态 | 在 `gmcut.gatemux.cn` 提供网页版，用户用自己的 GateMux 账号登录。生成费用记入用户本人或其企业的 GateMux 余额，gmcut 不代收款、没有钱包。 |
| 成本 | 服务器、存储、流量、视频处理由 GateMux 承担，计入 GateMux 的 token 成本。 |
| 合规 | ICP、大模型备案等商务与合规环节由 GateMux 完成，gmcut 挂在 GateMux 名下。内容审核（`422 moderation_blocked`）、实名（`403 realname_required`）由 GateMux 网关执行。 |
| 分成 | 不参与分成。 |
| 应用 | 沿用现有应用 `app_6192bdd29fa6870a`（与桌面端同一个 client_id），不另注册。 |
| 授权 | 重定向式 OAuth（授权码 + PKCE），不用 `pat`。 |
| 限流 | 不预设数值，把上游返回的限流与额度状态码转成友好提示。 |
| 企业 | GateMux 企业目前不限制成员可用的第三方应用，gmcut 不做应用白名单处理。 |

### GateMux 接口要点（2026-12-19 读文档）

- 授权：`GET https://rest.gatemux.cn/v1/oauth/authorize`，参数 `response_type=code`、`client_id`、`redirect_uri`、`state`、`scope`（空格分隔）、`code_challenge`、`code_challenge_method=S256`；可选 `organization`、`login_hint`、`prompt`、`nonce`。回调地址必须与登记值完全一致，未登记的回调直接返回 400，不跳转。
- 换令牌与刷新：`POST /v1/oauth/token`，`grant_type=authorization_code` 或 `refresh_token`。应用签发 `client_secret` 后，换令牌和刷新都必须带上（`client_secret_post`），否则 401 `invalid_client`。
- 令牌：`access_token`（`pat-gatemux-…`，1 小时，`Authorization: Bearer`），`refresh_token`（`rt-gatemux-…`，90 天，每次刷新轮换，旧值立即失效）。旧 refresh token 在轮换 10 秒后再被使用视为泄露，整个授权作废；每个用户在同一应用最多 20 个有效 refresh token，第 21 个挤掉最早的。
- 撤销：`POST /v1/oauth/revoke`，请求体 `{"token": "<refresh_token>"}` 连带撤销派生的 access token；未知令牌也返回 200。
- 身份：申请 `openid` 后调 `GET /v1/oauth/userinfo` 取 `sub`；或 `account:read` 调 `GET /v1/account/me` 取 `user_id`。**账号主键用 `user_id`（`sub`）**。`account_id` 是付费账户，同一企业的员工共用，不能当用户主键。
- 企业：用户在授权页自己选“这次授权记到”个人还是企业，gmcut 不做工作区选择。企业授权受企业、成员、应用三层额度约束，费用扣企业钱包。传 `organization`（企业短名）与 `login_hint`（工作邮箱）可锁定企业并跳转企业 SSO。`org:profile` 在企业所有者开启且员工同意后返回 `org`（企业名、角色、部门、工号、成本中心），否则为 `null` 且不报错。
- 安全事件回调：开发者后台“接入 → 安全事件回调”登记 https 地址；事件 `grant.revoked`、`grant.budget_exhausted`、`app.suspended`、`app.restored`、`app.archived`；ED25519 签名（公钥 `https://rest.gatemux.cn/.well-known/jwks.json`），签名内容为 `gatemux-security-event/v1`、事件 id、**自己的** client_id、时间戳、原始请求体 SHA-256 五行以 `\n` 连接；最多重试 10 次约 2 小时，可能重复，按 `id` 去重。
- 默认额度：用户授权时每月最多花 ¥50（美元钱包 $10），可在授权页或 GateMux 控制台“设备”页修改。1 小时内花费突增会自动暂停授权并吊销令牌。

### 错误提示映射

| 上游返回 | 处理 |
| --- | --- |
| 429 `app_rate_limited`、429 `gateway_busy`、503 `upstream_unavailable` | 提示请求繁忙、稍后再试；有 `Retry-After` 时照着显示。 |
| 429 `budget_exceeded` | 按 `window` 区分：`app_monthly` 提示到 GateMux 控制台调高 gmcut 的月上限；`member_daily`、`member_monthly` 提示联系企业管理员；`daily`、`monthly` 提示账户预算已用完；`app_per_request` 提示换便宜的模型或缩短输出。不自动重试。 |
| 402 `insufficient_balance` | 提示到 GateMux 充值（企业成员提示联系企业财务）。 |
| 401、403 `member_disabled`、403 `workspace_unavailable`、刷新返回 `invalid_grant` | 授权已失效：清掉本地令牌，请用户重新登录 GateMux。 |
| 403 `realname_required` | 提示先在 GateMux 完成实名。 |
| 422 `moderation_blocked` | 沿用桌面端已有的审核提示。 |
| 403 `model_not_allowed` | 提示该模型不可用。 |

### 与上游多租户的衔接（v2.1.0 代码）

- 登录：上游账号在基座 `packages/multiTenantScaffold/accounts.ts`，只有用户名密码登录（`loginWeb`），会话 Cookie 为 `toonflowWebSession`。需要新增“外部身份登录”：按 GateMux `user_id` 找到或创建账号并签发同样的会话，账号与 GateMux 身份的对应关系用新迁移建表（多租户数据库只用新迁移升级，见 [multiTenant.md](multiTenant.md)）。用户名密码注册对成员关闭，管理员仍用启动参数创建的账号登录后台。
- 模型：创作功能只经接入点 `apps/server/src/utils/ai/platformModels.ts`（能力 `models.catalog`）调用模型。gmcut 新增一个提供 `models.catalog` 的 GateMux 模型服务模块：目录沿用现有 GateMux 文本与媒体供应商；`resolve` 时把当前用户的 access token 注入为凭证；`reserveSnapshot`、`finalize` 不在本地记账（费用由 GateMux 结算）；`capture` 返回的 `platformFunded` 与无计费记录时的任务状态，实现时按宿主 `utils/media/tasks.ts` 的校验确定。上游的计费模块（`wallet.service`）与模型服务模块在 SaaS 站点不安装。
- 令牌：access token、refresh token 与过期时间一起用基座 `createSecret`（用途 `gatemuxCredential`）加密，存在成员外部身份的 `credential` 列，不下发前端。同一用户的刷新串行执行，多实例部署时用数据库锁保证同一时刻只有一个实例刷新（随模型服务模块实现）。
- 回调接口：授权回调与安全事件回调放在模块自己的路由下，收到 `grant.revoked` 时按 `user_id` 清掉令牌并让该用户的会话失效，`app.suspended`、`app.archived` 时全站提示暂不可用。
- 登录实现（2026-12-19 本地实测通过，未发布）：
  - 基座账号新增外部身份：表 `multiTenantExternalIdentity`（迁移 `0003ExternalIdentity`，主键 provider + subject，每个账号每种外部身份一条），`useAccounts` 增加 `loginExternal`、`readExternalCredential`、`writeExternalCredential`。按 provider + subject 找到成员账号，没有时按注册开关新建（账号名取 GateMux 的 `email_masked`，同名加编号，密码为随机值），只签发成员会话。
  - 接口 `GET /api/gatemux/web/login`（跳转授权页）与 `GET /api/gatemux/web/callback`（换令牌、读 `/v1/account/me`、登录），实现在 `apps/server/src/utils/gatemux/webAuth.ts`，在宿主身份模块的 `hostAccess.public` 里放行。授权流程状态（PKCE verifier、state、回调地址）封在加密的短期 Cookie `gmcutGatemuxLogin` 里（SameSite=Lax，只发给回调地址，10 分钟），多实例无需共享内存。失败时撤销这次授权并重定向到 `/?gatemuxLogin=<cancelled|expired|disabled|closed|uninitialized|failed>`，登录页据此提示（`uninitialized` 为站点还没有超级管理员）。
  - 启用条件：多租户模式且渠道 `gatemuxAuth` 为真。会话返回 `gatemuxLogin: true`，成员登录页只显示“使用 GateMux 账号登录”，不显示账号密码表单和注册；服务端成员注册接口返回 403。成员账号页不显示“修改密码”（基座账号页的 `passwordLogin` 为假）。管理员仍用账号密码从后台入口登录。多租户下桌面端的轮询授权接口（`/api/gatemux/auth/*`）返回 404，`getCredential` 不读全局配置里的凭证。
  - 环境变量：`GATEMUX_REDIRECT_URI`（回调地址，必须与应用登记的完全一致；不设时按请求的协议和主机拼出，反向代理后面可能是 http，正式站点必须设置）、`GATEMUX_CLIENT_SECRET`（签发后才设，启动时读取一次后从环境中删除）。
  - 换令牌请求用 `application/x-www-form-urlencoded`，已实测可用。
  - 本地实测：服务端加 `TOONFLOW_MODE=multiTenant TOONFLOW_SERVER_PORT=3000`、单独的 `TOONFLOW_DATA_DIR` 和指向 `http://127.0.0.1:5173/api/gatemux/web/callback` 的 `GATEMUX_REDIRECT_URI` 启动，前端 `bun run dev:web`，用 127.0.0.1 访问。首个超级管理员用 `TOONFLOW_ADMIN_USER`、`TOONFLOW_ADMIN_PASSWORD` 启动时创建，没有管理员时成员无法登录。
- 模型服务实现（2026-12-19，未实测）：
  - 新模块 `packages/multiTenant/gatemux`（槽位 `gatemux`，包 `gmcut.gatemux`）提供 `models.catalog`，实现在宿主 `apps/server/src/utils/gatemux/platform.ts`，经模块 SDK 路径 `@toonflow/multi-tenant-scaffold/host/utils/gatemux/platform` 交给模块。官方 `models`、`billing` 的 `bundle` 改为 `false`（两者都提供或依赖模型能力，同时预装会因“服务能力重复”无法加载）。
  - 目录：文本模型来自 GateMux `/v1/models`（全站共用 10 分钟缓存，用成员自己的授权读取），媒体模型来自与单机版同一份 `mediaProvider.ts`；对外供应商 ID 为 `gatemux`。超级管理员没有 GateMux 授权，文本目录为空。
  - 调用：`resolve` 时取当前成员的 access token 注入上游配置；媒体任务在 `capture` 时把成员编号与模型封进 `modelRouteCipher`（用途 `gatemuxRoute`），后台继续或重启恢复时按它取该成员的授权。`capture` 返回 `platformFunded: true`，站点不预占、不结算，`quote` 为空。
  - 续期：`webAuth.ts` 的 `memberAccessToken` 在剩余有效期不足 20 分钟时用 refresh token 续期并写回；续期返回 400/401 时清掉保存的令牌并提示重新登录。同一进程内同一成员的续期合并成一次；跨实例用基座 `accounts.updateExternalCredential` 在 MySQL 上锁住该成员的外部身份行再续期（SQLite 只用于单实例，不开事务），后拿到锁的实例读到已续期的新令牌就直接用，不会拿被轮换掉的旧 refresh token 再续。续期请求超时 20 秒，短于 MySQL 默认锁等待 50 秒。
  - 错误提示：媒体生成的 GateMux 错误在 `mediaProvider.ts` 按错误码与 `budget_exceeded` 的 `window` 转成中文提示（单机版同样受益）。文本生成和对话：模型 SDK 把上游错误拼成“状态码 + 错误正文”的文字，`platform.ts` 的 `run` 按其中的 GateMux 错误码（含预算窗口）或状态码换成中文提示并带 code `GATEMUX_ERROR`；宿主 `routes/ai/generate.ts`、`agent/runtime/requests.ts` 对平台路由原本只显示通用提示，改为带这个 code 的原样显示。已开始输出后才出错的仍是通用提示。
- 安全事件回调（2026-12-19，未实测）：接口 `POST /api/gatemux/web/events`（公开，`app.ts` 对它单独按原始请求体解析），实现在 `utils/gatemux/securityEvents.ts`。
  - 验签：请求头 `x-gatemux-event-id`、`x-gatemux-timestamp`（秒）、`x-gatemux-signature`（十六进制 ED25519）；签名内容为 `gatemux-security-event/v1`、事件编号、本应用 client_id、时间戳、请求体 SHA-256 十六进制五行以 `\n` 连接；时间差超过 300 秒拒绝。公钥取 `https://rest.gatemux.cn/.well-known/jwks.json`（缓存 1 小时，验不过时最多 5 分钟重读一次，逐个公钥尝试）。成功 204，签名不对 401，格式不对 400；GateMux 对非 2xx 按退避重试约 2 小时。
  - `grant.revoked`：按 `data.user_id` 找到成员，保存的令牌指纹（sha256 前 16 位十六进制）在 `data.token_fingerprints` 里时清掉令牌；成员已重新登录换了新授权的不受影响。处理可重复执行，不另做去重。没有让成员的站点登录失效：下次调用模型时提示重新用 GateMux 登录。
  - `app.suspended`、`app.archived`、`app.restored`：只记日志，不在本地拦截模型调用（2026-12-20 用户决定）。GateMux 会直接拒绝已暂停应用的请求；本地记状态在多实例下会因只有一个实例收到恢复事件而一直误拦。暂停时成员看到的是 GateMux 返回的错误提示。
  - `grant.budget_exhausted`、`test` 只确认收到。文本模型调用返回 401 时也清掉该成员的令牌。
  - 上线前在 GateMux 开发者后台“接入 → 安全事件回调”登记 `https://<站点>/api/gatemux/web/events`（必须 https、公网可达），用“发送测试事件”确认返回 204。
- 部署手册：[docs/gmcut/saasDeploy.md](../docs/gmcut/saasDeploy.md)（GateMux 后台准备、环境变量、systemd、Nginx、上线核对、扩成多实例）；部署相关的代码或环境变量变化时同步更新。
- 公网收口（2026-12-20 核对，用户决定不做改动）：上游多租户已覆盖，gmcut 不另加限制。
  - 上游已有：多租户接口默认拒绝，没有登记的接口谁都不能调用；插件安装、FFmpeg 管理、本地模型、MCP、自定义供应商、文件存储、数据库接口成员都调用不了。成员对话不提供插件开发、浏览器、网页抓取、全局素材、FFmpeg 工具，不接 MCP（`agent/tools/index.ts` 的 `multiTenantBlockedTools`）。网址导入图片拒绝本机和内网地址，重定向逐跳检查（`utils/workspace/download.ts`）。空间配额由“空间管理”模块提供。单次上传最大 100 MB，全站生成任务最多 1000 个。
  - 保留不改：成员对话仍可用沙盒工具（服务器子进程执行 Bash、JavaScript、Python，禁网、最长 60 秒、无内存与并发限制）和白模建模 trumanMap（首次使用下载建模引擎，用 Node 执行模型生成的建模代码）。需要时由管理员在后台“插件管理”停用。
  - 默认空间上限为 0（不限制），上线时由管理员在后台“空间管理”按需设置。
  - 2026-12-20 合入上游 `51faf988` 后：成员可在服务器上做固定几种视频处理（截取、提取音频、音画分离、镜头切分，`routes/workspaces/processVideo.ts`、`processMedia.ts`，参数不能自定义 FFmpeg 命令），管理员插件页多了“本地模型”；按上面的决定照上游放开。站点后台“系统更新”在 gmcut 下关闭（见 [gmcutUpstreamDiff.md](gmcutUpstreamDiff.md)）。
  - 不按成员限制同时运行的对话和生成任务数：模型费用记在成员自己的 GateMux 账号上，风险只在服务器负载，上线后看负载再定。
- 企业团队（2026-12-19 定方案，开发中）：应用已加 `org:profile` 授权。按 GateMux `account_id` 自动建 gmcut 团队（`org` 有值时，即授权记到企业、所有者开启成员信息共享、员工同意），费用和额度交给 GateMux 企业，团队页不再显示统一付费与累计限额；项目改为人人可共享。
  - 人人可共享（已改，未实测）：上游团队只有队长能共享自己的项目。gmcut 把共享标识从团队表移到成员记录（`projects/groupTables.ts` 迁移 `0006MemberSharing`，团队模块 `dataVersion` 升到 7，队长已共享的项目沿用原标识），任何成员都能共享、撤销自己的项目；离队、解散后作废，重新入队不会重新开放旧项目。团队页列出所有成员共享的项目并显示共享人。对手动建的团队同样生效。合并上游时注意 `groupTables.ts`、`groups.ts`、`tables.ts`、`member/teamProjects.vue` 的冲突。
  - 企业自动成团（已改，未实测）：网页登录多申请 `org:profile`（桌面端不变），回调里 `account/me` 的 `org` 有值时按企业 `account_id` 调团队模块 `syncEnterprise`（宿主 `webAuth.ts` 的 `syncEnterpriseTeam`，失败只记日志）。企业与团队的对应关系、成员最近所属企业存在团队模块迁移 `0007EnterpriseTeams` 新增的两张表里（团队模块 `dataVersion` 升到 8）。
  - 规则：没有企业团队就以企业名新建；已在手动团队的保留原团队，团队页提示“你所在的企业已有团队”；`org.role` 为 `owner`、`admin`（GateMux 文档只举例了 `member`，这两个取值未核实）的人登录时接任队长，原队长留在团队；登录时 `org` 为空或换了企业就移出原企业团队，队长被移出时整队解散，其他成员下次登录再自动成团；安全事件 `grant.revoked` 原因为 `account_disabled`、`account_closed` 时也移出。离职后不再登录的员工要等 GateMux 吊销授权才移出。
  - 企业团队不能用邀请码加入、手动退出、移除成员、转让或解散（服务端拒绝，页面隐藏）；项目共享照常。团队页对所有团队去掉了统一付费、累计限额和消费统计（gmcut 不走自己的账务），转让、移除、退出、解散的确认文案改为只讲共享。后台“团队管理”页（`teamAdmin/teams.vue`）同样去掉了扣费说明和成员弹窗里的累计消费、预占、累计限额列（2026-12-20），弹窗只列成员账号；接口仍返回这些字段，`contract.ts` 的 `formatCredits` 保留未用，减少与上游的差异。

### 现有应用需要调整的配置（在 GateMux 开发者后台，由用户操作）

- 回调地址：增加网页回调地址，例如 `https://gmcut.gatemux.cn/api/<模块路由>/callback`。改回调地址需要重新审核（约 3 个工作日），应先于开发提交。
- 权限：登录用已有的 `account:read` 调 `/v1/account/me` 取 `user_id`，不需要加 `openid`。企业团队要用时再加 `org:profile`；扩大权限需要重新审核，`org:profile` 属于敏感级别，需要验证官网与回调域名。
- `client_secret`：网页后端应使用。签发后轮询式授权是否也要求带上，文档没有说明，签发前先向 GateMux 确认，避免影响已发布的桌面端。
- 可信出口 IP：应用级设置，对同一应用的所有令牌生效。桌面端出口不固定，**沿用同一应用时不能填写**。
- 安全事件回调地址：上线前登记 `https://<站点>/api/gatemux/web/events`。
- 用量统计：网页版与桌面端共用 client_id，GateMux 后台的应用用量不再区分两端。

### 待确认

- 签发 `client_secret` 对现有轮询式授权的影响。
- 轮询页写返回 90 天 `pat`，接入方式对比页写“与重定向相同”（1 小时 access + 90 天 refresh），桌面端按 `pat` 实现，需确认后续是否变化。
- 部署方式（服务器规格、单实例还是多实例、OSS 桶与 CDN）。

## 后续需求（已记录，未排期）

以下需求用户已同意记录，但尚未确定排期；开始实施前需用户明确要求。

### 外部 MCP 支持 OAuth 授权

- 现状：外部 MCP 的远程连接（`http`、`sse`）只支持固定请求头（[packages/mcp/src/client.ts](../packages/mcp/src/client.ts) 中 `mcpServerSchema` 只有 `url`、`headers`），`stdio` 只支持环境变量；`packages/mcp`、`apps/server/src/utils/mcp`、MCP 设置面板中没有任何 OAuth 实现。要求浏览器授权的 MCP 服务无法接入，手动填写的 access token 过期后不会刷新。
- 方案：使用官方 `@modelcontextprotocol` 客户端 SDK 自带的 MCP 授权能力（服务端元数据发现、动态客户端注册、PKCE、刷新），通过传输层的 `authProvider` 接入。具体类名与参数以已安装的 SDK v2 版本为准，编码前核实。
- 宿主需补充：
  1. 按 MCP 服务分别持久化 client 信息、token 与 PKCE verifier（`settings` 或系统钥匙串，与 `pat` 的存储方式一并决定）。
  2. 回调地址：桌面端使用回环地址，例如 `http://127.0.0.1:<端口>/api/mcp/oauth/callback`；服务器部署需要固定回调域名。
  3. 界面：远程 MCP 增加“授权”按钮、授权状态与“断开授权”。
  4. 连接遇到 401 时触发授权，完成后重连；token 刷新交给 SDK。
- 同步策略：这是与 GateMux 无关的通用功能，优先以独立改动回馈上游，或先确认上游是否已在开发，避免 fork 内单独实现造成合并冲突。

### GateMux MCP 自动配置

- GateMux 提供 MCP 服务 `https://mcp.gatemux.cn/mcp`（如 `get_model_schema`、`run_model`、`submit_job`）。gmcut 用户授权后已有 `pat`，可由 gmcut 自动配置该 MCP 并填入 `Authorization: Key <pat>`，续期时同步更新，**不依赖上面的 MCP OAuth**。
- 注意：经 MCP 发起的生成同样扣用户余额，需在界面给出费用提示（也是 GateMux 付费 scope 的审核要求）。
- 建议在阶段 4（媒体供应商）完成后再评估是否内置。

## 与上游同步

- `git remote add upstream https://github.com/HBAI-Ltd/Toonflow-app.git`；`master` 跟踪上游，gmcut 定制在长期分支上定期 merge 上游（不 rebase）。
- 每次 merge 前检查上游许可是否变化（见“许可与品牌合规”）。
- [apps/server/src/router.ts](../apps/server/src/router.ts) 冲突不手工解决，merge 后执行 `bun run routes` 重新生成。
- 冲突热点：账号相关 Vue 组件、`bun.lock`、`packages/i18n` 的 22 份语言文件（gmcut 新增文案尽量少）。
- 合并前后按 [gmcutUpstreamDiff.md](gmcutUpstreamDiff.md) 逐项核对 gmcut 改过的上游文件（含 `packages/multiTenant` 里的 SaaS 改动与迁移顺序），新增 gmcut 改动时同步更新该文档。
- `README.md` 已按 gmcut 重写，`CONTRIBUTING.md`、`CODE_OF_CONDUCT.md` 已改为 gmcut 的仓库、Issue 与私密安全报告入口：合并上游冲突时保留我们的版本，再看上游改动里是否有需要吸收的开发流程变化（如 Bun 版本、命令）。`docs/readme/` 下的多语言 README 与 `docs/development.md` 仍为上游原文，README 不再链接前者。
- 同步流程（v2.0.12 起沿用）：在 `sync/upstream-<版本>` 分支 merge `upstream/master`；`router.ts`、`components.d.ts`、`bun.lock` 与 `packages/i18n` 字典取上游版本，之后本地执行 `bun install`、`bun run routes` 重新生成；字典不要提交 `extract` 的整文件重排结果，只同步品牌相关键（脚本思路：源码已改为 gmcut 的文案，把对应键与 22 种语言译文中的 Toonflow 替换为 gmcut）。
- 桌面端 merge 后必查：`git grep -E "local\.toonflow\.desktop|toonflow://|/opt/toonflow|toonflow-\$\{|toonflow\.(ini|pkg|deb)" -- apps/desktop packages/startup`，上游新增的更新、安装代码常写死上游标识，漏改会导致 gmcut 更新失败；上游新增的可见 Toonflow 文案按品牌补充规则处理，上游联系入口按 `community` 能力隐藏。
- 2026-12-19 同步上游 v2.1.0（分支 `sync/upstream-2.1.0`，61 个冲突）。要点：
  - 上游多租户已是正式功能（`TOONFLOW_MODE=multiTenant`，设置里的「多租户能力」页为部署向导）。gmcut 仍不提供：该页随 `community` 能力隐藏，`debug.yml` 的「构建独立站点及校验文件」改为 `if: false`，`release.yml` 不要求站点包。
  - 上游新增 `stores/multiTenant.ts` 的 `brandName`（站点名，单机回退默认名）：回退值改为 `brand.name`，各处通知标题、助手欢迎语、Agent 提示等随之显示 gmcut，不再逐处改。
  - 启动动画上游重做（新增 intro 段与浅色主题 `*Light` 标记，共 6 段）：保留上游分段与特效，用脚本把 title、logoPen、logoBody 的路径换成 gmcut 图形，按新旧缩放换算描边宽度与渐变坐标，`logo` 层的笔形填充用 gmcut 橙色。
  - 更新弹窗上游改为 `releaseIntro` + `releaseCategories` 结构，`gmcutNotes.ts` 已按新结构导出。
  - `appVersion.ts`（上游新增，构建版本统一入口）的开发回退值改为 `1.0.0`。
  - 本机无 bun 时，`router.ts` 用与 `core.ts` 相同规则的 node 脚本重算（先对照上游与 gmcut 现有 `router.ts` 逐字节一致再使用）；`bun.lock` 取上游后补回 `apps/desktop`、`apps/server` 的 `@toonflow/assets` 依赖。
  - 未处理、待定：Agent 默认系统提示词（`agent/runtime/prompt.ts` 的单机版）仍写“默认使用 Toonflow 模型”与 Toonflow 的费用核对路径，改为 GateMux 需先确认 GateMux 失败任务的退款规则；视频节点生成信息里的“Toonflow 任务”、通用设置协作名称说明、文件存储驱动提示词中的 Toonflow 文案。
- 2026-12-20 同步上游重新发布的 v2.1.0（`51faf988`，分支 `sync/upstream-2.1.0-update`，合并提交 `a50ab387`，3 个冲突）：README 保留 gmcut 版；插件页合并渠道隐藏与管理员“本地模型”标签；站点后台在线更新在 gatemux 渠道下关闭（`systemUpdate.ts`）。测试时在合并中途执行了 `git checkout` 当前分支，合并状态被清掉，首次提交成了单父提交，推送前已用同一棵树重建；注意事项见 [gmcutUpstreamDiff.md](gmcutUpstreamDiff.md)“合并时的通用原则”第 5 条。

## 用户线下事项与风险

- 联系 GateMux 运营开通开放平台；完成主体实名或企业认证；创建应用获取 `app_id`，登记 scope 与模型白名单，添加测试用户。
- 确认能否为 `gatemux.cn` 添加 DNS TXT 验证记录；若 gmcut 属于 GateMux 平台自有应用，不享受分成。
- 准备 Windows 代码签名证书、Apple 开发者账号（macOS 公证）。
- 部署 `gmcut.gatemux.cn` 的更新、遥测接收与隐私政策页面。
- 关闭插件市场后，第三方插件只能通过安装链接或本地导入安装。
