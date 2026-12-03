# Uvmeter

代码、包、环境变量、Cloudflare 资源名一律用 `uvmeter`（2026-12-03 由 `pvuv` 全量改名；环境变量前缀 `UVMETER_`）。
只有指向参考项目 pvuv.ai 的地方保留原名。

注重隐私的网站统计 + 无效流量识别 + AdSense 防护。功能参考 [qiayue/pvuv.ai](https://github.com/qiayue/pvuv.ai)，但**公开页不得使用 pvuv.ai 的名字与域名**（那是原作者在运营的真实产品）。

- 选型与约束：`docs/adr/0001-rust-stack.md`
- 结构：`crates/uvmeter-core`（边缘与源站共用，可编译到 wasm）· `crates/uvmeter-edge`（Cloudflare Worker，workers-rs）· `crates/uvmeter-server`（axum 源站，二进制 `uvmeter`）· `frontend/`（TanStack Start 控制台 + 落地页）· `packages/`（`@uvmeter/ioc`、`@uvmeter/http-client` 自 meme 仓移植；`@uvmeter/sdk` 是自研采集脚本 insight.js，由边缘 Worker 作静态资源托管，上报字段与 `uvmeter-core` 的 `IngestEvent` 一一对应）
- 本地开发：`make up`（compose 全栈，见 `Makefile` 与 `docker/docker-compose.yml`）；门禁 `make lint`（clippy 含 wasm、ast-grep、biome、tsc）
- 线上：backend → Railway，数据库 → Supabase（session 模式连接串），前端与边缘 → Cloudflare Workers。一次性准备、环境变量、发版顺序与回滚见 `DEPLOY.md`；
  发版照 meme：只在 `release/*` 分支上，`make release-backend VERSION=x.y.z` → `make deploy-edge` → `make deploy-frontend`
- **正式发布由用户执行**（2026-12-03 照 meme 同步）：代理只做本地验证、按要求提交推送，并给出版本、提交、发布顺序与命令；不跑写线上的命令
  （`make release-backend` / `deploy-*`、`wrangler deploy` / `secret put`、`seo:indexnow --submit`），不改 Railway / Supabase / Cloudflare 面板。
  发版清单、能不能发、发版完成后的收尾，一律按技能 `uvmeter-release`（`.agents/skills/uvmeter-release/SKILL.md`，`.claude/skills` 软链到 `.agents/skills`）做。
  只有用户明确说「发版完成」才合进 `main`、切下一版 `release/vX.Y.Z` 分支、第一个提交递增版本号（Cargo workspace + `frontend` + `packages/sdk`，连同两份锁文件）；合并或推送不算。
- 公开页（SEO / GEO）的前置标准、三处登记与验收：`docs/standards/seo-geo.md`。公开页 = 预渲染 + 正式主机名上由前端 Worker 实时 SSR（边缘缓存 5 分钟，
  失败退回预渲染；**要 Workers 付费版**），应用页（控制台、登录）= `ssr: false` 的 SPA 外壳，`noindex`
- 前端（照 meme）：`src/routes/*` 只做路由并委托 `src/pages/<Page>/index.tsx`；数据走 `repositories/*`（拼 path + zod schema）→ `stores/*`（MobX，经 `@uvmeter/ioc` 构造注入，`RootStore` 装配）；
  控制台外壳在 `src/layouts/ConsoleLayout`（登录守卫在 `_console` 路由的 `beforeLoad`）；令牌在 `frontend/tailwind.css` 的 `@theme`（与设计稿 Kit 同名）；
  `worker.ts` 负责 www / http 301、`/api` 同源转发、公开页实时 SSR、SPA 外壳与爬虫文件；robots 是 `public/robots.txt`，sitemap / `llms.txt` /
  `llms-full.txt` / 各页 `.md` 由构建后一步（`scripts/prerender`，要本机 Chrome）按 `PrerenderRoutes` 写出；正式域名等写死的事实在 `src/core/site/domain.ts`

## 设计稿（Claude Design）

- 设计项目：https://claude.ai/artifact/WyuQ587tMJK1aDFgLnxiaq（画布格式，每屏一个 `.dc.html` 画板）
- 当前版本：**Flow v1**（2026-12-02 开；同日第二稿按 museify 的结构重做）。**打开 `Main` 这一块**：它是整份可交互原型（一个状态机 + 右下角 PROTOTYPE ONLY 面板，按功能分组：Design notes · 公开站 · 登录 · 站点 · 看板 · 设置，下面是 EDGE STATES / ACCOUNT）。
  其余画板是它用 `<dc-import>` 挂进来的部件（相当于 museify 的 `flow-v8/*.jsx`，新画布类型只允许标记画板，所以拆成 `.dc.html` 子组件，每个只收一个 `app` 属性）：`HomeScreen`（01）· `SignInScreen`（02）· `Sidebar`（W0，280px）· `TopStrip`（W0）· `SitesScreen`（03）· `NewSiteModal`（03c–03g）· `DashboardScreen`（04）· `SettingsScreen`（05）· `NotesScreen`（Design notes）· `ProtoPanel`。另有 `Kit`（令牌与原子）、`Palette`（配色评审板，记录用）。
  第一稿（每屏一块静态画板）在设计项目历史版本 `1796208555-e46f`。
- 冻结的旧版本：无
- 本地只读副本：`.design/flow-v1/`（不入库，随时会过期，以 claude.ai 上的为准）
- 前端令牌文件：`frontend/src/styles/tailwind.css` 的 `@theme`，变量名与 Kit 画板的令牌同名；共享原子在 `frontend/src/components/`
- 文案：英文（v1）

### 视觉语言与产品规则摘要

- **深色控制台**（2026-12-02 产品负责人在配色评审板上选 A）：底 `ground #0E1116`、卡片 `surface #161B22`、细点阵纹理；**唯一主色**亮绿 `brand #C6F432`（上面的字用 `onBrand #0E1116`）只给主操作与链接；一屏一个主按钮。公开页同样是深色。
- 浮层：图表提示、不可逆操作的确认按钮用 `ink #F5F6F7` 底 + 深色字；通知是顶部居中的亮绿胶囊（带 ✕，至少 6 秒，照 museify 2026-11-20 的规则）。
- 控制台外壳照 museify：左侧栏 280px（Logo · + New site · All sites · 各站点，当前站点展开 Dashboard / Settings & code）+ 顶条（面包屑 · 账号与登出）。
- 字体：Space Grotesk（标题）· Inter（正文）· JetBrains Mono（标签、ID、表头）。
- **判定色保留给数据**（dataviz 按深色底 `#161B22` 校验通过）：clean `#4C8DFF` · suspect `#C98A2B` · bot `#E0567C` · crawler `#9277E6`。
- 口径：所有数字只算 `verdict = clean` 的 pageview，被排除的单独展示。
- 尚未实现的能力（广告防护、每日群体分析）在界面上标 SOON，不承诺版本。
- 看板「Traffic quality」下方三栏（2026-12-03）：爬虫按名字（`uvmeter-core` 的 `CrawlerCatalog`）· 被判原因（`BotFlags` 各位）· 来源网络（ASN）；bot 不给名字。

### 设计稿里已被后来的决定取代的内容

- 2026-12-03：任何邮箱已验证的 Google 账号都能登录，去掉了允许邮箱名单（`UVMETER_AUTH__ALLOWED_EMAILS`、业务码 40301 作废不复用）；设计稿 02c「Not allowed」与登录卡底部「owner may limit who can sign in」不再实现。
- 2026-12-03：设计稿里的品牌名 Humanmeter 已全部改为 Uvmeter（画布标题一起），嵌入代码改为 `https://in.uvmeter.ai/insight.js`。同日主站域名定为 `uvmeter.ai`（设计稿 Design notes › OPEN 1 关闭），API 是 `api.uvmeter.ai`。
- 2026-12-02：第一版的浅色方案（纸色底 + 深绿 `#145C46`，判定色 `#2563EB / #B7791F / #A33A1F / #8B6FD1`）已被深色方案 A 取代，所有画板已改色，配色评审板保留三个候选作记录。
