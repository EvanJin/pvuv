# Uvmeter

代码、包、环境变量、Cloudflare 资源名一律用 `uvmeter`（2026-12-03 由 `pvuv` 全量改名；环境变量前缀 `UVMETER_`）。
只有指向参考项目 pvuv.ai 的地方保留原名。

注重隐私的网站统计 + 无效流量识别 + AdSense 防护。功能参考 [qiayue/pvuv.ai](https://github.com/qiayue/pvuv.ai)，但**公开页不得使用 pvuv.ai 的名字与域名**（那是原作者在运营的真实产品）。

- 选型与约束：`docs/adr/0001-rust-stack.md`
- 结构：`crates/uvmeter-core`（边缘与源站共用，可编译到 wasm）· `crates/uvmeter-edge`（Cloudflare Worker，workers-rs）· `crates/uvmeter-infra`（与业务无关的基建：Cloudflare、Google、雪花 id、Waffo 协议；认识业务的封装留在 server）· `crates/uvmeter-server`（axum 源站，二进制 `uvmeter`；计费在 `modules/billing`，Waffo 准备步骤见 `DEPLOY.md` 4b）· `frontend/`（TanStack Start 控制台 + 落地页）· `packages/`（`@uvmeter/ioc`、`@uvmeter/http-client` 自 meme 仓移植；`@uvmeter/sdk` 是自研采集脚本 insight.js，由边缘 Worker 作静态资源托管，上报字段与 `uvmeter-core` 的 `IngestEvent` 一一对应）
- 本地开发：`make up`（compose 全栈，见 `Makefile` 与 `docker/docker-compose.yml`）；门禁 `make lint`（clippy 含 wasm、ast-grep、biome、tsc）；
  本地开发隧道 `make tunnel`（`https://dev.uvmeter.ai` → frontend，Waffo 测试回调走它；建法与坑见 `docs/dev/tunnel.md`）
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
- 当前版本：**Flow v2**（2026-12-03 开，同日用户「确认」，设计项目版本 `1796312116-eeaa`），在画布的 **Flow v2** 页、文件在 `project/v2/`。
  **打开 `MainV2` 这一块**：整份可交互原型（一个状态机 + 右下角 PROTOTYPE ONLY 面板，按功能分组：Design notes · 公开站 · 登录 · 站点 · 看板 · 设置 · Plan & usage，下面是 EDGE STATES / ACCOUNT）。
  其余画板是它用 `<dc-import>` 挂进来的部件（每个只收一个 `app` 属性；画布要求文件名不重复，所以与 v1 同名的加了 `V2` 后缀）：
  `HomeScreenV2`（01）· `SignInScreenV2`（02）· `SitesScreenV2`（03，含 03h 站点数到上限）· `NewSiteModalV2`（03c–03g）· `DashboardScreenV2`（04）· `SettingsScreenV2`（05）·
  `DocsScreen`（06 安装指南）· `PricingScreen`（07）· `LegalScreen`（08 条款 / 09 隐私）· `BillingScreen`（10 Plan & usage，10a–10i）· `BillingModal`（M1 结账 · M2 取消 · M3 降级）·
  `SiteHeader` / `SiteFooter`（W1 公开站页头页脚）· `SidebarV2`（W0，280px，底部套餐块）· `TopStripV2` · `NotesScreenV2`（Design notes：DECIDED / OPEN / 屏幕地图）· `ProtoPanelV2`。
  另有 `KitV2`（配色 E 的令牌与原子）、`Directions` 与 `Palette2`（两轮配色评审板，记录用）。
- 冻结的旧版本：**Flow v1**（画布 Flow v1 页，`project/*.dc.html`，入口 `Main`；只读不改）。v2 沿用 v1 而只换色的：04 看板、05 站点设置。
- 本地只读副本：`.design/flow-v1/`（不入库，随时会过期，以 claude.ai 上的为准）
- 前端令牌文件：`frontend/tailwind.css` 的 `@theme`，变量名与 Kit 画板的令牌同名；共享原子在 `frontend/src/components/`
- 文案：英文

### 视觉语言与产品规则摘要

- **深色、配色 E · Violet night**（2026-12-03 两轮评审后用户「配色选 E」）：底 `ground #100E17`（侧栏、代码块更深 `#0B0A10`）、卡片 `surface #1A1724`、细点阵纹理；
  **唯一主色**紫 `brand #7C4DFF`（悬停 `#6A3BF0`，上面的字 `onBrand #FFFFFF`）只给主操作；链接与小标题用 `brandText #A88BFF`；一屏一个主按钮。公开页同样是深色。
  其余令牌（`raised` `line` `field` `ink` `body` `muted` `brandBg` 与红 / 琥珀 / 蓝三组状态色）以 `KitV2` 为准。
- **浅色 / 深色两种模式**（2026-12-04 用户「还是 Violet 吧，但是把 light 模式加上」，设计稿版本 `1796355353-ff74` 用户「可以」）：深色 = 配色 E 原样，
  浅色「Violet day」只换令牌的值（底 `#F7F6FB`、卡片白、主色 `#6B3CF0`、链接 `#5B30D6`，全表见 `KitV2` 01 第二列）；判定色同色相各降一档。
  默认跟随系统，页头与控制台顶条的 ThemeToggle（W2）可选 System / Light / Dark，记在浏览器 localStorage（`uvmeter-theme`），不进账号。
  代码块两种模式都是深色。代码里：颜色类走 `@theme inline` → `--uv-*` 原始变量，浅色值在 `:root[data-theme='light']`；
  手写 CSS / 任意值写 `var(--uv-x)` 不写 `var(--color-x)`；要在浅色页里保持深色的块挂 `theme-dark`；`<head>` 启动脚本与 `ThemeStore` 的约定都在 `core/theme/theme-document.ts`。
- 浮层：图表提示、不可逆操作的确认按钮用 `ink #F3F1F8` 底 + 深色字；通知是顶部居中的紫色胶囊（白字，带 ✕，至少 6 秒，照 museify 2026-11-20 的规则）。
- 控制台外壳照 museify：左侧栏 280px（Logo · + New site · All sites · 各站点，当前站点展开 Dashboard / Settings & code）+ 顶条（面包屑 · 账号与登出）。
- 字体：Space Grotesk（标题）· Inter（正文）· JetBrains Mono（标签、ID、表头）。
- **判定色保留给数据**（dataviz 按卡片底 `#1A1724` 校验通过）：clean `#26B596` · suspect `#CC8E27` · bot `#EC5A8C` · crawler `#9A8BD6`。用量条等状态用琥珀 / 红，不借判定色。
- 口径：所有数字只算 `verdict = clean` 的 pageview，被排除的单独展示。
- **订阅**（2026-12-03 用户定）：只按真人（clean）pageview 计月用量；Free 1 万 · Starter $9 10 万 · Growth $19 50 万 · Business $49 200 万，站点 2 / 10 / 30 / 100，年付 = 10 个月；
  80% / 100% 发邮件，到 200% 暂停该账号全部站点采集到下月 1 日（UTC），升级后 1 分钟内恢复；连续两个月超额请用户升级；
  Waffo Pancake 收款（升级立即生效并抵扣、降级与取消在当期结束生效，照 meme）；扣款失败发邮件、Waffo 重试结束仍失败回免费档；降级后站点数超限时已有站点照常采集、只禁新建；
  所有套餐数据保留 24 个月；邮件走 Resend；**不提供自托管**，公开页不写自托管。条款 / 隐私里写到的能力必须与公开页同版上线（清单见 `LegalScreen` 文件头的 ⚠）。
- 尚未实现的能力（广告防护、每日群体分析）在界面上标 SOON，不承诺版本。
- 看板「Traffic quality」下方三栏（2026-12-03）：爬虫按名字（`uvmeter-core` 的 `CrawlerCatalog`）· 被判原因（`BotFlags` 各位）· 来源网络（ASN）；bot 不给名字。

### 设计稿里已被后来的决定取代的内容

- 2026-12-03：Flow v1 的配色 A（底 `#0E1116`、亮绿 `#C6F432`，判定色 `#4C8DFF / #C98A2B / #E0567C / #9277E6`）被 Flow v2 的配色 E 取代；v1 首页的「自托管 / 自己的 Cloudflare 账号」说法作废（不做自托管），首页次要关键词改为 web analytics with bot detection。

- 2026-12-03：任何邮箱已验证的 Google 账号都能登录，去掉了允许邮箱名单（`UVMETER_AUTH__ALLOWED_EMAILS`、业务码 40301 作废不复用）；设计稿 02c「Not allowed」与登录卡底部「owner may limit who can sign in」不再实现。
- 2026-12-03：设计稿里的品牌名 Humanmeter 已全部改为 Uvmeter（画布标题一起），嵌入代码改为 `https://in.uvmeter.ai/insight.js`。同日主站域名定为 `uvmeter.ai`（设计稿 Design notes › OPEN 1 关闭），API 是 `api.uvmeter.ai`。
- 2026-12-02：第一版的浅色方案（纸色底 + 深绿 `#145C46`，判定色 `#2563EB / #B7791F / #A33A1F / #8B6FD1`）已被深色方案 A 取代，所有画板已改色，配色评审板保留三个候选作记录。
