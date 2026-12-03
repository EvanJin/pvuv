# 安装指南页 · 价格页 SERP 调研 + 竞品价格（内部）· 2026-12-03

工具：WebSearch（美国结果，standard 模式）+ WebFetch（读官方价格页 / 文档）。所有搜索与抓取都在 2026-12-03 完成。
用途：给两张新公开页（insight.js 安装使用指南、价格页）定主词与搜索意图（`docs/standards/seo-geo.md` 第 1 条），
并留一份**只供内部参考**的竞品价格表（第 3 节，**不得出现在任何公开页**：公开页不点名竞品）。

与已有公开页的分工：首页 `/` 主词 AdSense invalid traffic protection，次词 self-hosted web analytics with bot detection
（`docs/seo/2026-12-02-serp.md`）。下面两页都不用这两个词作主词。
2026-12-03 补记：用户定「不做自托管」，首页次词随 Flow v2 改为 web analytics with bot detection（去掉 self-hosted），落地时改首页 seo。

## 0. 写文案前必须知道的产品事实（读 `packages/sdk/src/*.ts` 核过）

- 嵌入：`<script defer src="https://in.uvmeter.ai/insight.js" data-site="SITEID"></script>`；`data-site` 必须是 8 位字母数字，
  缺了或格式错只在控制台打一条 `[uvmeter] data-site is missing or invalid; tracking is off.`，不启动（`config.ts`）。
- 可选属性：`data-api`（上报到另一个源，用于把脚本与上报挂到站长自己的域名下）、`data-spa="false"`（关掉 SPA 路由监听，**默认开**）、
  `data-exclude="/admin/*,/preview/*"`（逗号分隔，只支持 `*` 通配）。
- JS API 只有三个：`uvmeter.track(name, props)`、`uvmeter.identify(id)`、`uvmeter.reset()`（`uvmeter.ts`）。重复引入脚本只启动一次。
- 蜜罐：页面里放一个对真人不可见、带 `data-uv-honeypot` 的链接，被点就是脚本（`signals.ts`）。
- **会写一方 cookie**：visitor_id 存一方 cookie（尽量种在主域）+ localStorage 备份，13 个月；session_id、user_id 存 localStorage（`identity.ts`）。
  → 公开页**不能**写 cookieless / no cookies / no consent banner needed，也不要去抢 "cookieless analytics" 这类词。可以写 privacy-focused
  （不存 IP 等要以后端实际为准，写之前再核）。

## 1. 安装 / 使用指南页（insight.js）

### 1.1 候选词第一页

| 候选词 | 第一页结果（标题 · 类型） | 判断 |
| --- | --- | --- |
| `add analytics script to website` | CMU「Site-Wide Scripts」· Google Analytics 帮助「Set up the Analytics Google tag」「Basic instructions」· Akamai/Linode「Google Analytics for Websites」· Appwrite 博客「Add Appwrite analytics to your website」· CA 州政府 webstandards「Add analytics to your site」· Siteimprove / Acquia / Oracle / Microsoft Dynamics 各自的「add the script」文档 | **全是文档 / how-to 页，没有榜单**；有 Appwrite 博客、Siteimprove、Acquia 这类中小厂商自己的安装文档进第一页。意图：信息型 how-to（我手上有一段脚本，放哪）。页面类型与我们要做的完全一致。**选它** |
| `install website analytics` | PostHog「Web analytics installation」· Matomo「installation」· Vercel Analytics quickstart · Google Analytics「Set up Analytics」· Simple Analytics「How to add our script」/「Install Simple Analytics」· Cloudflare「Web Analytics get started」· Akamai「Open Web Analytics install」· Vultr「Install Ackee」 | 也是厂商安装文档，但都是成熟品牌，且一半是**自托管服务器安装**（Matomo / OWA / Ackee），意图混杂。作次级长尾 |
| `how to add tracking code to website` | HubSpot「Install the HubSpot tracking code」（同一页十几个参数变体占满）+ GA「Basic instructions」 | HubSpot 一家独占，**不碰** |
| `privacy friendly analytics install` | Cloudflare 博客（privacy-first analytics）· WordPress 插件页（Simple Analytics、Pirsch、Friendly Analytics）· Ghost 博客 · GitHub awesome 列表 · dev.to · Matomo / Piwik PRO「what is privacy friendly analytics」· Plausible 介绍页 | 混杂：插件页 + 品牌介绍 + 科普。我们会写 cookie（见第 0 节），「privacy friendly」可以提但不宜作主词 |
| `track custom events javascript analytics` | Klaviyo / Customer.io / LaunchDarkly / Brevo / Adobe AEM 的 custom event 开发文档 | 营销自动化类开发文档占满，搜的人多半在用那几家。只作 H2「How do I track custom events?」 |
| `bot traffic detection script` | Fingerprint 博客「Build your own bot detection script」· dev.to 教程 · Cloudflare / Akamai / Okta / Imperva / Fastly / Netacea 的 learning 词条 · Shopify 博客 · DataDome「exclude bot traffic from Google Analytics」 | 意图是「自己写一个检测脚本」或安全厂商科普，大品牌词条多。**不作这页的词**（若做，属于另一篇科普文） |
| 补查：`exclude bot traffic from website analytics` | Google Analytics「Known bot-traffic exclusion」· HubSpot「Exclude traffic from your site analytics」· Adobe Analytics bot rules 三篇 · PostHog「Managing bot and AI traffic」 | 全是**产品文档**，PostHog 这种中型厂商的文档能进第一页；正好是我们的差异点（判定 clean / suspect / bot / crawler）。作长尾放进 H2 |
| 补查：`track pageviews in single page app analytics script` | Google「Measure single-page applications」（GA4、GTM）· Cloudflare「Web Analytics SPA」· Matomo「SPA tracking」· HubSpot track-page-view · Simple Analytics「Trigger custom page views」 | 文档类，意图精准（SPA 开发者），作 H2 |
| 补查：`cookieless analytics script install` | Amplitude、Acquia、WordPress 插件、DataFast changelog、Ghost 论坛 | 我们有 cookie，**不碰** |

### 1.2 结论（待产品负责人确认）

- **主词：`add analytics script to website`**（how-to 文档意图；第一页全是文档，中小厂商的安装文档能进；与首页主词 / 次词都不重叠）。
- 长尾（放 H2 与首段，不作 H1）：
  1. `exclude bot traffic from website analytics`（产品差异点，第一页是产品文档）
  2. `track custom events javascript`（`uvmeter.track`）
  3. `track pageviews in single page app`（SPA 默认开）
  - 次级：`install website analytics`
- 互链：首页 → 本页（「Install in one line」CTA / 页脚）；本页 → 首页（bot 判定是什么、AdSense 防护 SOON）、→ 价格页、→ 控制台新建站点（游客视角：链到登录）。

### 1.3 拟定（文案英文）

- 地址：**`/docs/install-analytics-script`**（含主词实词 analytics script；留 `/docs` 前缀给以后的文档页，内页加 `BreadcrumbList`：Home › Docs › Install）。
  若短期内不会有第二篇文档，可改用 `/install-analytics-script`，**发布前定死，发布后不改**。
- `<title>`：**How to Add an Analytics Script to Your Website — Uvmeter**（56 字符）
- H1：**Add the Uvmeter analytics script to your website**
- meta description（147 字符）：
  **Add one script tag to count real visitors. Uvmeter labels every pageview clean, suspect, bot or crawler at the edge. Custom events, SPAs, exclusions.**
- 首段（GEO，H1 下两句直接回答）草稿：
  > Paste `<script defer src="https://in.uvmeter.ai/insight.js" data-site="YOUR_SITE_ID"></script>` into the `<head>` of every page, and pageviews start arriving in your dashboard. Each pageview is checked at the edge and labeled clean, suspect, bot or crawler, and your numbers count only the clean ones.
- H2（按人会怎么问）：
  1. How do I add the analytics script to my website?
  2. Where should the script tag go — head or body?
  3. How do I track custom events with JavaScript?（`uvmeter.track('signup', { plan: 'free' })`）
  4. How do I connect events to a signed-in user?（`identify` / `reset`）
  5. Does it track pageviews in a single-page app?（默认开；`data-spa="false"` 关）
  6. How do I exclude pages like /admin from analytics?（`data-exclude`）
  7. How is bot traffic kept out of my numbers?（边缘判定 + 可选蜜罐 `data-uv-honeypot`；AdSense 防护标 SOON）
  8. Can I serve the script from my own domain?（`data-api`）
  9. Why am I not seeing any data?（`data-site` 无效时的控制台警告、广告拦截插件、`data-exclude` 命中）
- 结构化数据：`BreadcrumbList`；可选 `TechArticle`/`HowTo`（Google 已不给 HowTo 富结果，标不标都行）。若第 9 组问答要标 `FAQPage`，
  确认首页 FAQ 不含同一组问答（全站同一组只标一处）。
- 诚实：不写 cookieless；不写「躲开拦截列表」这类承诺（`data-api` 只说「从你自己的域名提供」）；判定准确率之类的数字没有来源就不写。

## 2. 价格页

### 2.1 SERP：`privacy friendly analytics pricing`

第一页：Piwik PRO「Introducing new pricing」博客 · Simple Analytics `/pricing` 与学生页 · Simple Analytics 写的「Pirsch Pricing [2025] … and a better alternative」「Piwik PRO Pricing … better alternative」（竞品截流页）· Matomo `/pricing` · Matomo「What is privacy friendly analytics」· Cookiebot 产品页 · Capterra（PRYVY）· OMR（Scoby）· Fathom `/pricing` · GitHub awesome 列表 · Indie Hackers。

补查 `website analytics pricing comparison plausible fathom simple analytics`：G2 / Findstack / softwares.com 对比页、dev.to、PostHog「best Plausible alternatives」、Simple Analytics 的「X pricing and a better alternative」系列、Swetrix 对比页。

判断：
- 意图是**商业调查型 + 品牌导航型**：搜的人要么已经知道某个品牌、要看它的价格页，要么在比价。第一页被各品牌自己的 `/pricing` 和
  「竞品价格 + 更好的替代品」截流页占满。
- 我们的规范不点名竞品，做不了截流页；一个新品牌的 `/pricing` 在这个泛词上排不上去。
- **结论：价格页当品牌导航页做，不追泛词**。主词就是 `uvmeter pricing`（品牌词，零竞争，要的是搜品牌的人一眼看到价格）。
  差异点（若产品定为「bot / crawler 不计费」）写进 title 与首段，提升点击率，而不是去抢泛词。

### 2.2 拟定（文案英文；价格未定前不上线这一页）

- 地址：**`/pricing`**
- `<title>`：**Pricing for Bot-Filtered Web Analytics — Uvmeter**（48 字符）。若计费口径还没定，退回 **Pricing — Uvmeter**。
- H1：**Uvmeter pricing**
- meta description（146 字符）：
  **Uvmeter pricing: privacy-focused web analytics that counts only real visitors. See what each plan includes and how bot and crawler hits are counted.**
- H2：
  1. What does each plan include?
  2. What counts as a pageview?（只算 `verdict = clean`？——以产品决定为准）
  3. Do bot and crawler hits count toward my plan?
  4. What happens if I go over my limit?
  5. Is there a free plan or trial?
  6. When will the AdSense ad guard be available?（SOON，不承诺版本）
- 结构化数据：按规范**不写 `offers`**，直到价格定了；内页加 `BreadcrumbList`；FAQ 若标 `FAQPage`，不与首页重复。
- 定位机会（只供内部）：第 3 节里没有一家明确写「bot 不计入计费额度」（Fathom / Plausible 只说过滤、没写计费；Umami 写明每个 pageview 都算一个事件；
  Plausible 说「被 bot 冲超了、之后恢复正常就可能不用升级」）。若我们定为「只按 clean pageview 计费」，这是可以写进 title / 首段的真实差异点，
  **但公开页只陈述自己，不点名、不对比别家**。

## 3. 竞品价格参考（**仅内部，不得出现在公开页**）

全部数字 2026-12-03 查看。「官方」= 厂商自己的页面；「第三方」= 聚合站 / 竞品写的，可信度低，用前再核。美元、按月付；年付一般「送两个月」。

### 3.1 隐私统计（按 pageview 计费）

| 产品 | 入门价 / 档位 | 免费档 | 站点上限 | 数据保留 | bot 是否计入计费 | 来源 |
| --- | --- | --- | --- | --- | --- | --- |
| Plausible | Starter $9 · Growth $14 · Business $19（均为 10k pageviews/月起；更高档位价格页是 JS 滑块，抓不到）；第三方称 100k 档为 $19 / $29 / $39（**未核实**）；Enterprise 定制；年付送 2 个月 | 无；30 天试用、免信用卡 | Starter 1 · Growth 3 · Business 10 · Enterprise 10+ | Starter 写「No retention limit」，其余档未写 | 计费 = 全团队 pageviews + 自定义事件；文档说过滤 UA、数据中心 IP、自动化浏览器等，「被 bot 冲超了、之后恢复正常就可能不用升级」，**没写 bot 不计费**；偶尔超一个月不收钱，连续两个月超要升级 | 官方 https://plausible.io/#pricing · https://plausible.io/docs/subscription-plans · https://plausible.io/docs/bot-traffic-filtering ；第三方 100k 档：WebSearch 聚合结果（seline.com、comparetiers.com 等） |
| Fathom | $15/100k · $25/200k · $45/500k · $60/1M · $100/2M · $140/5M · $200/10M · $290/15M · $380/20M · $470/25M · 25M+ 定制；年付 = 月价 × 10 | 无；7 天试用（要信用卡） | 每档至少 50 个站，加 50 个 $10/月 | 无限 | 「Automatic bot filtering」，bot 在入库时被过滤、单独计数，「never included in your pageviews」；**计费口径没写** | 官方 https://usefathom.com/pricing · https://usefathom.com/docs/features/bot-detection |
| Simple Analytics | Free $0 · Self-serve $20/月起（按估算月 pageviews，滑块 100k–2.5M；按「data points」用量计费）· 加用户 $20/月 · Enterprise 定制 | 有：免费、「unlimited pageviews」（合理使用）、5 个站、1 用户、**只留 1 个月**、要挂徽章 | Free 5；付费未写 | Free 1 个月；付费「更长」未写具体 | 默认按 UA 与浏览器痕迹挡 bot；「Advanced robot blocking」按数据中心 IP 给数据点打 robot 标签；**计费口径没写** | 官方 https://www.simpleanalytics.com/pricing · https://docs.simpleanalytics.com/robot-blocking |
| Umami Cloud | Hobby $0（100K 事件/月，不可超）· Pro $20（1M 事件，超出 $0.00003/事件）· Business $200（10M 事件，超出 $0.00002/事件）· Enterprise 定制 | 有：Hobby，1 个站、6 个月保留 | Hobby 1 · Pro 20 · Business 无限 | Hobby 6 个月 · Pro 2 年 · Business 5 年 | 价格页只说「Each website pageview counts as one event」，没提 bot；开源代码用 isbot 按 UA 过滤（第三方 DeepWiki 说明，未核官方文档） | 官方 https://umami.is/pricing ；第三方 https://deepwiki.com/umami-software/umami/4.5-bot-detection-and-security |
| Pirsch | Standard $6 · Plus $12（10k pageviews/月起；更高档「Variable」，价格页不列）· Enterprise 定制 | 无；30 天试用、免信用卡 | Standard 50 · Plus / Enterprise 无限 | 无限 | 额度 = pageviews + 事件 + 10% 会话延长；价格页没提 bot；文档 FAQ 地址 404，未查到 | 官方 https://pirsch.io/pricing |
| Cloudflare Web Analytics | 免费 | 全免费 | 未走 Cloudflare 代理的站 10 个（FAQ：软上限 10，可找支持调）；走代理的站不限 | 可查最近 6 个月；原始 beacon 数据留 7 天，之后聚合到约 10% | 文档没写 bot 处理；查询会动态抽样（0.0001%–100%） | 官方 https://www.cloudflare.com/web-analytics/ · https://developers.cloudflare.com/web-analytics/limits/ · https://developers.cloudflare.com/web-analytics/faq/ |

### 3.2 无效流量 / 点击欺诈工具

注意：下面大部分是**广告主侧**（保护 Google Ads / Meta 投放预算），不是 AdSense 发布者侧；真正面向发布者的只有 MonetizeMore Traffic Cop、
Fraudlogix、几个 WordPress 插件，以及 DoubleVerify / IAS / Pixalate 这类企业级（报价制）。

| 产品 | 侧 | 价格 | 额度 / 范围 | 试用 | 来源 |
| --- | --- | --- | --- | --- | --- |
| MonetizeMore Traffic Cop | **发布者**（说覆盖 GIVT / SIVT 与导致 AdSense 封号的点击欺诈；FAQ 称把 pageview 分成 Human / Suspect / Invalid 三类——**与我们的判定最像**） | 标准版：搜索摘要显示「$99/月/域名、7 天试用」（**官方页 504，未能直接核实**）；Premium：「Starts at $720/month」，面向 1M+ pageviews/月 | Premium：140+ IVT 信号、80+ Google 广告政策检查、点击滥用防护、Measure / Block 两种模式；标准版资格「只要站上在跑数字广告」 | 标准版见左；Premium 未写 | 官方 https://www.monetizemore.com/solutions/traffic-cop/ · https://www.monetizemore.com/solutions/traffic-cop-premium/ ；$99 来自 WebSearch 摘要（monetizemore.com 的 Traffic Cop 落地页） |
| Fraudlogix | 发布者 / 广告技术 | 第三方：post-bid 分析免费；IP 黑名单 $2,000/月起；pre-bid 阻断有页面写 $5,500 固定费（**互相矛盾，未核实**） | — | — | WebSearch 摘要（fraudlogix.com 对比页、rfp.wiki） |
| Pixalate | 企业 | 免费档 / $2,999/月 premium / 企业（说的是 Enrichment API，不一定是发布者 IVT 监测） | — | — | https://developer.pixalate.com/pricing （WebSearch 摘要） |
| WordPress 插件：Ad Invalid Click Protector (AICP)、HapiGuard、Invalid Traffic Blocker | 发布者（AdSense 点击轰炸） | 免费（HapiGuard「core features free」；Invalid Traffic Blocker 要 IPHub API key） | 按点击次数 / IP 封广告位 | — | https://wordpress.org/plugins/ad-invalid-click-protector/ · https://wordpress.org/plugins/invalid-traffic-blocker （WebSearch 摘要） |
| TrafficGuard | 广告主 | Shield $49/月（月投放 ≤ $30k，只保护 Google 搜索广告、1 个域名）；Scale / Enterprise 定制 | 页面不提 AdSense | Shield 30 天试用 | 官方 https://www.trafficguard.ai/pricing |
| ClickCease（CHEQ） | 广告主 | $149/月（10,000 流量、不限网站）；Enterprise 定制；年付省 $268 | Google / Meta / Microsoft 广告 + WordPress bot 防护；不提 AdSense | 7 天（要信用卡） | 官方 https://www.clickcease.com/pricing/ |
| Fraud Blocker | 广告主 | Starter $79（5,000 次广告点击、1 站）· Pro $99（25,000、50 站）· Enterprise $489+（250,000+）；年付约 8 折；页面内 JSON-LD 的价格与可见价格不一致 | Google Ads、Facebook、Instagram；不提 AdSense | 7 天 | 官方 https://fraudblocker.com/pricing |
| Lunio | 广告主 | 不公开，「a small fraction of your ad spend」，要询价 | Google、Bing、Meta、TikTok 等；不提 AdSense | 14 天流量审计 | 官方 https://lunio.ai/pricing |

### 3.3 几点观察（内部）

- 隐私统计这一档的入门价集中在 **$6–$20/月**，按 pageview（或事件）分档；有免费档的只有 Simple Analytics（只留 1 个月）、Umami Cloud（100K 事件、6 个月）、Cloudflare（全免费、抽样）。
- **没有一家在价格页上明确写「bot 不计入计费额度」**。Fathom / Plausible 都说入库前过滤，但计费口径没写；Umami 明写每个 pageview 算一个事件。
  「只按 clean pageview 计费 + 被排除的单独展示」是可以讲清楚的差异点。
- 发布者侧 IVT 工具要么是免费的 WordPress 插件（按点击计数、粗糙），要么是 $99–$720+/月的 Traffic Cop 与企业报价制；
  MonetizeMore 自己也说月广告收入低于 $5,000 的小站「不是理想客户」（WebSearch 摘要）——中小 AdSense 站长这一层是空的，与首页选词结论一致。

## 来源（2026-12-03 查看）

搜索（WebSearch，standard）：`add analytics script to website` · `install website analytics` · `how to add tracking code to website` ·
`privacy friendly analytics install` · `track custom events javascript analytics` · `bot traffic detection script` ·
`analytics script that excludes bot traffic` · `exclude bot traffic from website analytics` · `cookieless analytics script install` ·
`track pageviews in single page app analytics script` · `privacy friendly analytics pricing` ·
`website analytics pricing comparison plausible fathom simple analytics` · `AdSense invalid click protection tool for publishers pricing` ·
`AdSense click bombing protection plugin invalid traffic publishers` · `invalid traffic detection for publishers IVT monitoring pricing small publishers` ·
`MonetizeMore Traffic Cop pricing AdSense invalid traffic` 及若干核对 bot 计费口径的搜索。

抓取（WebFetch）：
- https://plausible.io/#pricing （`/pricing` 返回 404）· https://plausible.io/docs/subscription-plans · https://plausible.io/docs/bot-traffic-filtering
- https://usefathom.com/pricing · https://usefathom.com/docs/features/bot-detection
- https://www.simpleanalytics.com/pricing · https://docs.simpleanalytics.com/robot-blocking
- https://umami.is/pricing
- https://pirsch.io/pricing
- https://www.cloudflare.com/web-analytics/ · https://developers.cloudflare.com/web-analytics/limits/ · https://developers.cloudflare.com/web-analytics/faq/
- https://www.monetizemore.com/solutions/traffic-cop/ · https://www.monetizemore.com/solutions/traffic-cop-premium/
- https://www.trafficguard.ai/pricing · https://www.clickcease.com/pricing/ · https://fraudblocker.com/pricing · https://lunio.ai/pricing
- 失败：https://www.monetizemore.com/starter （超时）· https://www.monetizemore.com/invalid-traffic-solution-traffic-cop/ （504）· https://docs.pirsch.io/get-started/faq （404）· https://comparetiers.com/tools/plausible （403）
