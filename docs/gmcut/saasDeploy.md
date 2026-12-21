# gmcut SaaS 版部署手册

本文说明如何把 gmcut 的多租户站点（SaaS 版，方案 A）部署到公网：成员用 GateMux 账号登录，模型由 GateMux 提供，费用记在成员自己的 GateMux 账号上（企业授权时记到企业）。设计背景见 [.agent/gatemuxContext.md](../../.agent/gatemuxContext.md) 的“SaaS 版（方案 A）”。

> 文中的密钥、密码一律用占位符表示。真实的 `client_secret`、数据库密码、OSS AccessKey、站点密钥只放在服务器的环境变量文件里，不提交到仓库、不发到聊天工具。

## 一、部署形态

先单实例上线，需要时再扩成多实例：

| 形态 | 数据库 | 文件存储 | 适用 |
| --- | --- | --- | --- |
| 单实例（推荐起步） | SQLite（默认），或 MySQL / 阿里云 RDS | 本机磁盘，或阿里云 OSS | 一台服务器 |
| 多实例 | 必须 MySQL / 阿里云 RDS | 必须共享存储（阿里云 OSS） | 负载上来后，见“十、扩成多实例” |

起步就用 RDS + OSS 的单实例，以后加实例不用搬数据；用 SQLite + 本机磁盘最简单，以后换库换存储可以在后台“平台设置 → 数据库 / 文件存储”里迁移。

请求链路：

```text
成员浏览器 ──https──▶ Nginx（证书、反向代理） ──http──▶ gmcut 站点（Bun，127.0.0.1:10888）
                                                         ├─▶ 数据库（SQLite / RDS）
                                                         ├─▶ 文件存储（本机 / OSS）
                                                         └─▶ rest.gatemux.cn（登录、模型）
GateMux ──https──▶ /api/gatemux/web/events（安全事件回调）
```

## 二、上线前在 GateMux 开发者后台准备（由应用所有者操作）

这几项有审核周期，先于服务器部署提交。

1. **网页回调地址**：在应用的回调地址里增加 `https://<站点域名>/api/gatemux/web/callback`。改回调地址需要重新审核（约 3 个工作日）。
2. **授权范围**：网页登录申请 `models:read responses:create media:create files:write account:read billing:read org:profile`。`org:profile` 已加；它属于敏感级别，需要验证官网与回调域名。
3. **`client_secret`**：网页后端换令牌、续期时会带上。签发前先向 GateMux 确认签发后对已发布桌面端的轮询式授权有没有影响；确认没有影响再签发。签发后所有换令牌和续期都必须带上，否则返回 `invalid_client`。
4. **可信出口 IP**：不要填。桌面端与网页版共用同一个应用，桌面端出口不固定，填了桌面端会用不了。
5. **安全事件回调**：服务器上线后登记 `https://<站点域名>/api/gatemux/web/events`（必须 https、公网可达），用“发送测试事件”确认返回 204（见“八、上线核对”）。
6. **企业团队**：企业所有者需在 GateMux 打开“允许应用读取成员信息”，员工登录时同意 `org:profile`，gmcut 才会按企业自动成团。

## 三、服务器准备

- 系统：Linux x64 或 ARM64（Debian / Ubuntu 均可）。
- Bun：与 `apps/desktop/runtimeInfo.json` 的 `version` 一致（当前 1.4.5）。
- 域名与证书：一个解析到服务器的域名（例如 `app.gmcut.gatemux.cn`，以实际登记的回调域名为准），Nginx 配 https 证书。
- 端口：对外只开 80 / 443；站点本身只监听 `127.0.0.1`。
- 可选：阿里云 RDS MySQL、阿里云 OSS 存储桶（建议与服务器同地域，走内网）。
- 不需要预装 FFmpeg、Git 以外的其他依赖（SaaS 成员用不到服务器上的 FFmpeg）。

## 四、构建

在服务器（或同架构的构建机）上：

```bash
git clone https://github.com/emmelleai/gmcut.git /opt/gmcutSite
```

```bash
cd /opt/gmcutSite && git checkout <发布标签> && bun install --frozen-lockfile
```

```bash
cd /opt/gmcutSite && bun run build
```

`bun run build` 会构建节点、工具、文件扩展、前端、服务端和多租户模块，产物在 `build/`：`build/server/index.js` 是入口，`build/web` 是页面，`build/multiTenant` 是预装的多租户模块（gmcut 的 gatemux 模块随站点安装，上游的官方模型服务与账务模块不安装）。

> 也可以用 `bun apps/server/scripts/packageSite.ts <目录>` 打成独立站点包再拷到服务器，但它要求使用校验清单里的同一个 Bun 可执行文件；gmcut 的 CI 目前关闭了站点包构建（`debug.yml` 的“构建独立站点及校验文件”为 `if: false`），所以这里直接在服务器上构建运行。

## 五、环境变量

写在 `/etc/gmcut/site.env`（权限 `600`，属主为运行服务的用户）：

```bash
# 运行模式与监听
TOONFLOW_MODE=multiTenant
TOONFLOW_SERVER_PORT=10888
TOONFLOW_SERVER_LOOPBACK=1
TOONFLOW_DATA_DIR=/var/lib/gmcut/data

# 站点密钥：32 字节随机数的标准 Base64，用 openssl rand -base64 32 生成；所有实例相同，丢失后已加密的数据无法解开
TOONFLOW_MULTI_TENANT_SECRET=<站点密钥>

# 首个管理员：只在第一次启动时需要，登录成功后从文件里删掉这两行（保留时每次启动都会把该管理员密码重置为这里的值）
TOONFLOW_ADMIN_USER=<管理员账号>
TOONFLOW_ADMIN_PASSWORD=<至少 8 位的管理员密码>

# GateMux 网页登录
GATEMUX_REDIRECT_URI=https://<站点域名>/api/gatemux/web/callback
GATEMUX_CLIENT_SECRET=<GateMux 签发的 client_secret，未签发时整行不写>
```

可选：数据库与文件存储用环境变量指定时，后台对应页面只能查看、不能修改。不写时数据库为数据目录里的 SQLite，存储为本机磁盘，可以之后在后台修改。变量名规则是 `前缀_配置项`（配置项按驱动字段名转成大写下划线）：

```bash
# 阿里云 RDS MySQL
TOONFLOW_DATABASE=aliyunRds
TOONFLOW_DATABASE_HOST=<RDS 内网地址>
TOONFLOW_DATABASE_PORT=3306
TOONFLOW_DATABASE_USER=<数据库账号>
TOONFLOW_DATABASE_PASSWORD=<数据库密码>
TOONFLOW_DATABASE_DATABASE=<库名>
# 开启 SSL 时还要在 RDS 控制台开启“数据安全性 → SSL”，并把证书包里 ApsaraDB-CA-Chain.pem 的内容填进 TOONFLOW_DATABASE_CA
TOONFLOW_DATABASE_SSL=true
TOONFLOW_DATABASE_CA=<CA 证书内容>

# 阿里云 OSS
TOONFLOW_STORAGE=aliyunOss
TOONFLOW_STORAGE_REGION=<地域，例如 cn-hangzhou>
TOONFLOW_STORAGE_BUCKET=<存储桶>
TOONFLOW_STORAGE_ACCESS_KEY_ID=<AccessKey ID>
TOONFLOW_STORAGE_ACCESS_KEY_SECRET=<AccessKey Secret>
# 同地域的阿里云服务器用 internal，其余用 public
TOONFLOW_STORAGE_NETWORK=internal
TOONFLOW_STORAGE_PREFIX=<可选，对象前缀，例如 gmcutSite/>
```

驱动的完整配置项与取值以后台“平台设置 → 数据库 / 文件存储”里驱动的表单为准；启动报错时会列出缺少或不合法的环境变量名。OSS 的 AccessKey 建议用只授权该存储桶的 RAM 子账号。

其他：

- `TOONFLOW_CHANNEL` 不要设置（默认就是 gatemux 渠道；设成 `toonflow` 会回到上游行为、关闭 GateMux 登录）。
- `GATEMUX_APP_ID` 只在切换到测试应用时设置，正式站点不写。

## 六、用 systemd 运行

`/etc/systemd/system/gmcut-site.service`：

```ini
[Unit]
Description=gmcut SaaS site
After=network-online.target
Wants=network-online.target

[Service]
User=gmcut
WorkingDirectory=/opt/gmcutSite
EnvironmentFile=/etc/gmcut/site.env
Environment=NODE_ENV=production
ExecStart=/usr/local/bin/bun --no-env-file build/server/index.js
Restart=on-failure
RestartSec=3
# 等正在进行的生成与对话收尾
TimeoutStopSec=120

[Install]
WantedBy=multi-user.target
```

```bash
sudo useradd --system --home /var/lib/gmcut --shell /usr/sbin/nologin gmcut
```

```bash
sudo mkdir -p /var/lib/gmcut/data && sudo chown -R gmcut:gmcut /var/lib/gmcut /opt/gmcutSite
```

```bash
sudo systemctl daemon-reload && sudo systemctl enable --now gmcut-site
```

```bash
journalctl -u gmcut-site -f
```

启动日志出现“成员访问站点根地址，管理后台路径请查看数据目录下 startup.json 的 adminPath”即为成功。

## 七、Nginx 反向代理

```nginx
server {
  listen 443 ssl http2;
  server_name <站点域名>;
  ssl_certificate     /etc/nginx/ssl/<站点域名>.pem;
  ssl_certificate_key /etc/nginx/ssl/<站点域名>.key;

  # 单次上传最大 100 MB
  client_max_body_size 110m;

  location / {
    proxy_pass http://127.0.0.1:10888;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    # 对话、生成进度和实时协作是流式响应，不能缓冲
    proxy_buffering off;
    proxy_cache off;
    proxy_read_timeout 3600s;
    proxy_send_timeout 3600s;
  }
}

server {
  listen 80;
  server_name <站点域名>;
  return 301 https://$host$request_uri;
}
```

## 八、上线核对

1. **管理后台**：打开 `https://<站点域名><adminPath>`（`adminPath` 在 `/var/lib/gmcut/data/startup.json` 里，是 `/` 加 32 位十六进制），用 `TOONFLOW_ADMIN_USER` 登录。成功后从 `site.env` 删掉管理员账号密码两行并重启服务。
2. **后台设置**：
   - 站点设置：站点名称、Logo、登录页图片按需上传。
   - 空间管理：设一个默认空间上限（默认 0 为不限制）。
   - 自助注册保持开启：成员第一次用 GateMux 登录时会自动建账号，关闭注册后新成员无法登录。账号密码注册在 GateMux 登录开启时已自动关闭。
   - 插件管理：成员对话里的沙盒工具（服务器上执行 Bash、JavaScript、Python）和白模建模（下载并运行建模引擎）默认可用，不需要可以停用。
3. **成员登录**：退出管理员，打开 `https://<站点域名>/`，点“使用 GateMux 账号登录”，授权后回到站点并进入创作页。
4. **模型调用**：新建项目，发一条对话、生成一张图片，确认能出结果；在 GateMux 控制台能看到这个成员账号下的用量。
5. **安全事件**：在 GateMux 开发者后台登记 `https://<站点域名>/api/gatemux/web/events`，点“发送测试事件”，确认返回 204；服务日志不应出现“签名校验未通过”。
6. **企业团队**（有企业客户时）：企业成员登录后，在“团队”页看到以企业名自动建的团队。企业管理员（`org.role` 为 `owner`、`admin`）登录后接任队长——这两个取值 GateMux 文档未写明，首次上线时实际核对一次。

## 九、日常运维

- **升级**：

```bash
cd /opt/gmcutSite && git fetch && git checkout <新标签> && bun install --frozen-lockfile && bun run build
```

```bash
sudo systemctl restart gmcut-site
```

  多租户模块的数据库升级在启动时自动执行（只加新迁移，不删数据）。升级前先备份。

- **备份**：
  - 数据目录 `/var/lib/gmcut/data`（SQLite 时含全部账号与项目登记；本机存储时含项目文件）。
  - 用 RDS / OSS 时按各自的备份、版本控制策略。
  - `site.env` 另行离线保存，尤其是 `TOONFLOW_MULTI_TENANT_SECRET`：它加密了成员的 GateMux 令牌和数据库、存储配置，丢失后只能让成员重新登录、重新填写配置。
- **维护模式**：后台“运行模式”可一键开启维护并写说明，成员端显示维护提示。
- **日志**：`journalctl -u gmcut-site`。GateMux 相关日志前缀为 `[GateMux 授权]`、`[GateMux 安全事件]`，不含令牌和用户编号。

## 十、扩成多实例

gmcut 已处理多实例下的令牌续期（按成员加数据库行锁）和安全事件（不依赖本地状态），扩容按上游多租户的集群方式：

1. 先把单实例迁到 MySQL / RDS 和 OSS（后台“平台设置 → 数据库 / 文件存储”的“迁移并切换”，或部署时就用环境变量指定）。迁 MySQL 前必须已配置 `TOONFLOW_MULTI_TENANT_SECRET`。
2. 所有实例使用同一份 `site.env`：同一个站点密钥、`GATEMUX_CLIENT_SECRET`、`GATEMUX_REDIRECT_URI`、数据库和存储配置，同一版本的构建产物。
3. 同一台机器跑两个进程：用 PM2 和仓库里的 [`deploy/multiTenant/cluster.json`](../../deploy/multiTenant/cluster.json)（入口 `build/server/clusterWorker.js`，端口从 `TOONFLOW_WORKER_BASE_PORT` 起，默认 24201），机内用 [`workers.cfg`](../../deploy/multiTenant/workers.cfg) 分流。
4. 多台机器：前面用 HAProxy（参考 [`multiTenantProxy.cfg`](../../deploy/multiTenant/multiTenantProxy.cfg)），以 `GET /api/multiTenant/ready` 做健康检查；`GET /api/events` 和 `POST /api/collab/{join,send,leave}` 必须固定送到同一个协作进程。
5. 升级多实例要安排维护窗口：全部停掉旧版本，再启动新版本，不支持新旧版本混跑。

## 十一、待确认事项

- `client_secret` 签发对桌面端轮询式授权的影响（见“二”）。
- `org.role` 中企业管理员的实际取值（见“八”第 6 条）。
- 服务器规格：模型生成在 GateMux 执行，服务器主要承担页面、文件和对话调度；起步 2 核 4 GB 可先试，按负载调整（经验值，未压测）。
