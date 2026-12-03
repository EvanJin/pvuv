# 部署 Uvmeter

三样东西分开部署：

| 部件 | 去哪 | 配置文件 | 发布命令 |
|---|---|---|---|
| backend（Rust，`uvmeter all`：API + 队列消费 + 分区维护） | Railway | `railway.json` + `crates/uvmeter-server/Dockerfile` | `make release-backend VERSION=x.y.z` |
| 数据库 | Supabase（PostgreSQL） | — | 迁移随 backend 部署自动跑 |
| edge（insight.js + `POST /in`，写 Cloudflare Queue） | Cloudflare Workers | `crates/uvmeter-edge/wrangler.toml` | `make deploy-edge` |
| frontend（落地页 + 控制台，`/api` 同源转发到 Railway，公开页实时 SSR） | Cloudflare Workers | `frontend/wrangler.json` + `frontend/worker.ts` | `make deploy-frontend` |

```
浏览器 ──insight.js / POST /in──▶ edge Worker（in.uvmeter.ai）──▶ Cloudflare Queue ──(HTTP pull)──▶ backend（Railway）──▶ Supabase
   └──控制台 / 落地页──▶ frontend Worker（uvmeter.ai）──/api/*──▶ backend（api.uvmeter.ai）
                                                     backend ──写站点配置──▶ 边缘 KV（SITE_CONFIG）◀── edge 读
```

**发布分工**（2026-12-03 照 meme 同步）：正式发布（`make release-backend`、`make deploy-edge`、`make deploy-frontend`、`wrangler secret put`、
面板上的改动）**都由用户执行**。代理做本地验证、按要求提交推送，交付发版清单（版本、提交、要发哪几样、顺序、命令、库与外部服务的变更、发布后检查）。
清单怎么核对、怎么写，以及「发版完成」后的合并与切分支，按技能 `.agents/skills/uvmeter-release/SKILL.md`。

---

## 一次性准备

### 1. Supabase

1. 新建项目，记下数据库密码。
2. Project Settings › Database › Connection string，选 **Session pooler**（端口 **5432**，IPv4 可用），并在末尾加 `?sslmode=require`：
   ```
   postgresql://postgres.<project-ref>:<密码>@aws-0-<region>.pooler.supabase.com:5432/postgres?sslmode=require
   ```
   - **不要用 Transaction pooler（6543）**：它不支持预处理语句，SeaORM（底层 sqlx）会报错。
   - 不用 Direct connection：它只有 IPv6，Railway 出站连不上。
3. 不需要手动建表：每次 backend 部署前 Railway 会跑 `uvmeter migrate`（建表 + 提前建好当月起三个月的事件分区）。

### 2. Google OAuth

Google Cloud Console › APIs & Services › Credentials › Create credentials › OAuth client ID（Web application）：

- Authorized JavaScript origins：`https://uvmeter.ai`（本地开发再加 `http://localhost:5393`）
- Authorized redirect URIs：`https://uvmeter.ai/oauth/callback`（本地开发再加 `http://localhost:5393/oauth/callback`）

记下 Client ID 与 Client secret。回调地址必须**逐字一致**：backend 会用 `UVMETER_AUTH__APP_BASE_URL + /oauth/callback` 比对。

### 3. Cloudflare

域名先接入 Cloudflare（DNS 托管在 Cloudflare 即可）。

**Workers 要付费版**（Workers Paid，2026-12-03 起）：前端 Worker 在正式主机名上实时渲染公开页，每次约 5–11 ms CPU，免费版单次上限 10 ms；
超了平台直接报 1102，**不会**退回预渲染。升级在 Workers & Pages › Plans。发版后在 Workers › `uvmeter-frontend` › Metrics 看错误数与 CPU 时间。

在仓库根执行（先 `bunx wrangler@4 login`）：

```bash
# 边缘读的站点配置
bunx wrangler@4 kv namespace create SITE_CONFIG          # 记下 id（已建：uvmeter_site_config = 5e0457eea5ec4c61a3c1e1ed84d786df）
# 上报队列 + 死信队列，消费方式是 HTTP pull（backend 主动拉取）
bunx wrangler@4 queues create uvmeter-ingest
bunx wrangler@4 queues create uvmeter-ingest-dlq
# 必须带 --dead-letter-queue：不带的话重试 3 次仍失败的消息会被直接删除。backend 对「版本比自己新」的消息
# 故意不 ack、等它进死信队列再回放（见 crates/uvmeter-server/src/modules/event/source.rs），没有死信队列这类消息就丢了。
bunx wrangler@4 queues consumer http add uvmeter-ingest --dead-letter-queue uvmeter-ingest-dlq
bunx wrangler@4 queues info uvmeter-ingest                    # 记下队列 id（已建：38f7ae94dc134c41bfaa0b6efa962cf3），填到 Railway
# IP 哈希密钥（明文 IP 不出边缘）。按年轮换即可，轮换会让 IP 哈希不连续
openssl rand -hex 32 | bunx wrangler@4 secret put IP_HASH_SECRET -c crates/uvmeter-edge/wrangler.toml
```

再建一个给 backend 用的 **API Token**（My Profile › API Tokens › Create Custom Token），权限：

- Account › **Queues** › Edit（拉取与确认消息）
- Account › **Workers KV Storage** › Edit（写站点配置）

记下 Token 与 Account ID。

### 4. Railway

1. New Project › Deploy from GitHub repo，选这个仓库。
2. 服务 Settings：
   - **Source › Branch：`deploy/backend`**（只有 `make release-backend` 会写这个分支，推到别的分支不会部署）；
   - 构建与启动由仓库根的 `railway.json` 决定：按 `crates/uvmeter-server/Dockerfile` 构建，部署前跑 `uvmeter migrate`，启动 `uvmeter all`，健康检查 `/api/health`；
   - Networking › Custom Domain：`api.uvmeter.ai`（按 Railway 给的 CNAME 在 Cloudflare 加 DNS 记录；开代理时 SSL/TLS 模式用 Full）；
   - 副本数 1 即可（消费端可以多副本并行拉取，分区维护是幂等的）。
3. Variables（层级用 `__`，前缀 `UVMETER_`）：

| 变量 | 值 | 说明 |
|---|---|---|
| `UVMETER_POSTGRES__URL` | Supabase session pooler 连接串 | 见上 |
| `UVMETER_AUTH__APP_BASE_URL` | `https://uvmeter.ai` | 控制台地址，校验 OAuth 回调用 |
| `UVMETER_GOOGLE__CLIENT_ID` | Google Client ID | |
| `UVMETER_GOOGLE__CLIENT_SECRET` | Google Client secret | 密钥 |
| `UVMETER_CLOUDFLARE__ACCOUNT_ID` | Cloudflare Account ID | |
| `UVMETER_CLOUDFLARE__API_TOKEN` | 上面建的 Token | 密钥 |
| `UVMETER_CLOUDFLARE__QUEUE_ID` | `38f7ae94dc134c41bfaa0b6efa962cf3`（uvmeter-ingest，2026-12-03 改名重建） | 不是队列名 |
| `UVMETER_CLOUDFLARE__SITE_CONFIG_KV_ID` | `5e0457eea5ec4c61a3c1e1ed84d786df`（uvmeter_site_config） | 须与边缘 wrangler.toml 的 KV id 一致 |
| `RUST_LOG` | `info,sqlx=warn,sea_orm=warn,sea_orm_migration=info` | 可选 |

`PORT` 由 Railway 注入，backend 自动读取；`UVMETER_AUTH__COOKIE_SECURE` 缺省就是 `true`，线上不要改。

### 5. 域名与部署配置

域名已全部定下（2026-12-03）：主站 `uvmeter.ai` · API `api.uvmeter.ai` · 上报 `in.uvmeter.ai`，都托管在同一个 Cloudflare 账号下。
仓库里的部署配置已经填好正式值；`make deploy-*` 发布前仍会跑 `tools/release/check-placeholders.sh`，防止新加的配置项带着占位发出去。

| 文件 | 字段 | 值 |
|---|---|---|
| `frontend/wrangler.json` | `routes` | `uvmeter.ai` 与 `www.uvmeter.ai`（Worker 自定义域名，部署时 Cloudflare 自动建 DNS 记录与证书；www 由 Worker 301 到 apex） |
| `frontend/wrangler.json` | `vars.ORIGIN_HOST` | `api.uvmeter.ai`（Railway 的自定义域名；`/api` 同源转发的目标，留空则 `/api` 一律 503） |
| `frontend/wrangler.json` | `vars.SSR_API_ORIGIN` | `https://api.uvmeter.ai`（实时 SSR 直接打后端，不绕回本站 `/api` 再进一次 Worker） |
| `frontend/src/core/site/domain.ts` | `SiteDomain.CANONICAL_ORIGIN` / `PROD_HOSTS` | `https://uvmeter.ai` / `uvmeter.ai`、`www.uvmeter.ai`（canonical、sitemap、哪些主机名算正式站；原来的 `CANONICAL_HOST` 与 `UVMETER_APP_PUBLIC_ORIGIN` 已去掉） |
| `crates/uvmeter-edge/wrangler.toml` | `routes` | `in.uvmeter.ai` |
| `crates/uvmeter-edge/wrangler.toml` | `kv_namespaces[0].id` | `5e0457eea5ec4c61a3c1e1ed84d786df` |
| `docker/.env.deploy`（从 `.env.deploy.example` 复制，不入库） | `UVMETER_APP_INGEST_ORIGIN`、`UVMETER_APP_GOOGLE_CLIENT_ID`、`UVMETER_APP_SELF_SITE_ID` | 前两个必填；本站统计的站点 ID 必须声明、可以留空 |

`uvmeter.ai` / `www.uvmeter.ai` 上如果已有 A / AAAA / CNAME 记录，Worker 自定义域名会建不上，先删掉。

### 6. 前端 Worker 的配置项（`frontend/wrangler.json` 不写注释，解释在这里）

- `html_handling: "drop-trailing-slash"`：地址一律不带尾斜杠，与 canonical 一致。副作用：`_shell.html` 的地址是 `/_shell`（`worker.ts` 的 `SpaShell` 按这个取）。
- `not_found_handling: "none"`：不让平台兜底（SPA 兜底会让任何地址都回 200），状态码由 `worker.ts` 定：`config/routes.ts` 里的应用路由回外壳 200，其余回外壳 404。
- `run_worker_first: true`：非正式主机名（`*.workers.dev`、本地）上每条响应都要带 `noindex`，只有 Worker 改得了响应头。
- `compatibility_flags: ["nodejs_compat"]`：TanStack Start 的服务端入口用 `node:async_hooks`，`process.env` 也要它才读得到 vars。
- `define: { "import.meta.url": … }`：vite 出的服务端分块里有 `createRequire(import.meta.url)`，wrangler 二次打包后 `import.meta.url` 是 undefined，
  模块一加载就抛（meme 实测）。给个固定值是权宜。
- `version_metadata`（`env.CF_VERSION_METADATA`）：公开页边缘缓存的键带部署版本 id。缓存的 HTML 引用那一版带 hash 的 JS / CSS，发版后旧文件就没了。
- `compatibility_date` 不能晚于本机 wrangler 自带运行时支持的日期，否则 `wrangler dev` 起不来。

本地预览前端 Worker：先 `bun run --filter @uvmeter/frontend build`，再 `bun run --filter @uvmeter/frontend preview:worker`（localhost:8807，
脚本带了 `--host localhost`：配置里有自定义域时 `wrangler dev` 会把请求地址改写成 `http://uvmeter.ai/…`，Worker 当成正式站去跳 https，本地就成了 301 死循环）。
要看正式站的分支（实时 SSR、爬虫文件）：`bunx wrangler@4 dev --port 8807 --local --host uvmeter.ai --local-upstream uvmeter.ai --upstream-protocol https`，
响应头 `X-Render: ssr` 表示这一页是实时渲染的。

---

## 发版

照 meme：**只在 `release/vX.Y.Z` 分支上发版**，发之前工作区要干净、本地与远端是同一个提交。这一版只发改了的那几样（判断方法见技能 `uvmeter-release`）。

```bash
make release-backend VERSION=0.1.0   # 1. backend：打 tag backend-v0.1.0 并推 deploy/backend，Railway 自动构建部署
make deploy-edge                     # 2. 边缘：构建 insight.js 与 wasm，wrangler 发布
make deploy-frontend                 # 3. 前端：宿主上构建（读 docker/.env.deploy，要本机 Chrome）→ IndexNow 比较 → 发布 → IndexNow 提交
```

**顺序不能反**：

- backend 先于 edge：队列消息带 `schema_version`，消费端遇到比自己新的版本会拒收（不确认，消息留在队列里等重投）。所以新版消息格式要先让 backend 认识，edge 才能开始写。
- backend 先于 frontend：前端调的接口要先上线。

只检查不发布：`make backend-image`（本地构建线上同款镜像）、`make deploy-edge-check`、`make deploy-frontend-check`（wrangler dry-run）。

### 切新版本（照 meme 的固定流程）

当前版本提交、推送后，留在当前 `release/vX.Y.Z` 等用户明确说「**发版完成**」；等待期间的修正继续提交到当前版本，
不因为已合进 `main`、已推送、检查通过就提前切新版本或递增版本号。收到「发版完成」后：

1. `release/vX.Y.Z` 快进合进 `main` 并推送；
2. 从最新 `origin/main` 切 `release/vX.Y.(Z+1)`；
3. **第一个提交只改版本号**：`Cargo.toml` 的 `[workspace.package] version`、`frontend/package.json`、`packages/sdk/package.json`，
   连同 `Cargo.lock`（三个 `uvmeter-*` crate）与 `bun.lock`（`frontend`、`packages/sdk` 两个工作区）里的版本；
   用 `cargo metadata --locked --format-version 1 > /dev/null` 与 `bun install --frozen-lockfile --dry-run` 确认锁文件对得上；
   `packages/ioc`、`packages/http-client` 是移植来的框架包，版本号不跟应用走；
4. 改完立刻 `git push -u origin release/vX.Y.(Z+1)`：`make deploy-*` 与 `make release-backend` 都要求分支在远端。

### 回滚

- backend：`make release-backend VERSION=<旧版本号>`（tag 已存在时只部署不打 tag；脚本会列出将撤下的提交并要求确认）。
- edge / frontend：切到旧版本的 release 分支再 `make deploy-edge` / `make deploy-frontend`，或在 Cloudflare 面板 Workers › Deployments 回滚到上一个版本。

### 发布后自查

```bash
curl -sS https://api.uvmeter.ai/api/health                # {"code":0,"data":{"status":"ok","db":true},...}
curl -sS https://in.uvmeter.ai/insight.js | head -c 80     # 采集脚本可下载
curl -sS https://uvmeter.ai/api/health                     # 前端 Worker 同源转发到 backend
curl -sSI https://uvmeter.ai/ | grep -i x-render            # x-render: ssr（公开页实时渲染；没有这一行 = 退回了预渲染，看 Worker 日志的 ssr failed）
curl -sSI https://www.uvmeter.ai/ | grep -i location        # 301 到 https://uvmeter.ai/
curl -sS https://uvmeter.ai/robots.txt                     # frontend/public/robots.txt，带 Sitemap
curl -sS https://uvmeter.ai/sitemap.xml                    # 构建后一步按 PrerenderRoutes 写的
curl -sS https://uvmeter.ai/llms.txt                       # 同上；各页还有 .md（首页 /index.md）
curl -sSI https://uvmeter.ai/sites | grep -i x-robots       # x-robots-tag: noindex（应用页是 SPA 外壳）
```

然后在控制台用 Google 登录 → 新建站点（成功即说明 KV 写入正常，失败会提示「Couldn't publish the site to the edge」）→
把嵌入代码放到一个测试页面上打开 → 一分钟内看板出现 pageview（说明边缘 → 队列 → backend 拉取 → Supabase 整条链路通了）。
