# SEO / GEO 前置标准（公开页必须遵循）

2026-12-03 照 meme 仓的 `docs/standards/seo-geo.md` 移植（用户：「把 meme 项目的发布流程和规范同步到这个项目」），只留与本仓有关的部分。
全局规范（`~/.claude/CLAUDE.md`）已要求「有公开页的项目，SEO / GEO 与编码规范同级、同样前置」；本文件是它在本仓的落法。

凡是新建公开页（落地页、工具页、指南）或改公开页的标题 / 结构 / 文案，下面几条**写进方案（plan）与每个 subagent / reviewer 的说明里**，
方案里逐条给出答案再动代码；不等评审或用户提醒才补。

## 写代码之前，方案里要定的

1. **词与意图**：主词 + 两三个长尾，看过 Google 第一页的标题与页面类型（工具页 / 指南 / 论坛 / 大品牌榜单），存档到 `docs/seo/<日期>-<主题>.md`
   （带日期；60 天内的存档直接用）。我们的页面类型要与第一页一致，头部词是大品牌榜单的就不碰。写明与已有公开页的**分工**（不同主词，不互抢）和**互链对象**。
2. **地址**：小写、连字符、含主词实词、无尾斜杠；**发布后永不改**（要改就是另一个页面，旧地址要 301，见下）。
3. **标题 / H1 / description**：`<title>` 主词靠前、带 ` — Uvmeter` 后缀、约 60 字符内；恰好一个 H1、含主词实词；
   description ≤ 160 字符、写这一页能解决什么（文案英文，v1）。
4. **首段直接回答**（GEO）：H1 下面两句话就说清「这页给你什么、怎么做到」，AI 摘取与精选摘要都摘这一段；H2 按人会怎么**问**来写；
   每个数字有来源（示意数字必须标 SAMPLE / Illustrative）。
5. **结构化数据**：本页自己的问答才标 `FAQPage`（同一组问答全站只标一处，页面上画的与结构化数据是同一份数据）；不写还没定的价格（`offers`）；
   内页加 `BreadcrumbList`。
6. **内容诚实**：只写产品今天做得到的；还没做的标 SOON、不承诺版本；不写 guaranteed、不点名竞品；不使用参考项目的名字与域名。
   画出来才有意义的整块（示意卡、界面演示）加 `{...LlmsMarkup.SKIP}`（`frontend/src/core/prerender/domain.ts`），不进 `.md` 与 `llms-full.txt`。

## 写代码时（同一个提交里接完）

- **三处登记**，`bun run routes:check`（在 `make lint` 里）机械核对：
  1. 路由文件 `frontend/src/routes/<…>.tsx`：**不写** `ssr: false`（那是应用页的标记），`head()` 用 `PublicHead.of({ path, title, description, jsonLd })`
     （`frontend/src/core/site/public-head.ts`：canonical、og、robots、指向 `.md` 的 alternate 都由它出，不各自手写）；
  2. `frontend/scripts/prerender/routes.ts` 的 `PrerenderRoutes.ALL`（预渲染、sitemap、`llms.txt`、`.md` 都从这里读）；
  3. `frontend/config/routes.ts`（Worker 认识的地址）。
- 页面入口照前端规矩放 `src/pages/<Page>/index.tsx`，路由只委托。
- 公开页是**游客视角**：线上由 Worker 实时 SSR 并进边缘缓存、人人共用。登录后才有的东西只在浏览器接管后出现（`useEffect` 里确认身份，
  不放进 loader / beforeLoad —— 它们在服务端也跑）；构建检查会拦预渲染里出现的登录后入口。
- 公开页将来要从后端拉数据时：loader 里用 store（服务端由 `ServerHttp` 直接打后端、匿名）；实时 SSR 里拉不到就抛错（`ServerHttp.isRuntimeSsr()`），
  让 Worker 退回预渲染那份、不缓存缺数据的页。
- 进来的链接：至少从一个已收录的页链进来（页头 / 页脚 / 相关页），构建检查查孤儿页。
- **删掉 / 搬走一个公开页**：旧地址要 301 到新页（照 meme 的 `config/redirects.ts` + Worker 的 `LegacyRedirects` 加；本仓第一次需要时建），
  同时从三处登记里拿掉。不要让旧地址回 404：它已被收录、可能有外链。

## 验收

- 机械门禁（过不了就是没做完）：`make lint`（含 `routes:check`）+ 前端生产构建（`bun run --filter @uvmeter/frontend build`，要本机 Chrome）。
  构建后一步的 `SnapshotCheck` 查：H1、`<html lang>`、title、description（超 160 警告）、canonical、og:url、robots `index, follow`、`.md` alternate、
  `.md` 恰好一个 `# `、登录后的入口、`<img>` 的 alt、孤儿页。
- 人工：打开这一页的 `dist/client/<页>.md` 读一遍，确认不看图也读得懂；结构化数据在产物 HTML 里核对一次。
- **不是 SEO 的改动**（重构、性能、删功能）碰到公开页时，改前改后的公开产物（去掉资源 hash 与 TanStack 时间戳后的 HTML、JSON-LD、`.md`、
  sitemap、`llms.txt`、`robots.txt`）逐个 diff，**必须零差异**；有差异就说明每一处是不是有意的。
- 发布：IndexNow **随 `make deploy-frontend` 自动提交**（发布前拿每页 `.md` 与正式站比，只报改过 / 新加的页，规则见
  `frontend/scripts/seo/indexnow.ts` 文件头）；只改了结构化数据、或自动那一步没报成时，手动 `bun run --filter @uvmeter/frontend seo:indexnow <地址> --submit`。
  新页发布后在 Google Search Console 手动「请求编入索引」（Google 不认 IndexNow）。

## 现在的公开页

| 地址 | 主词 | 结构化数据 | 选词存档 |
| --- | --- | --- | --- |
| `/` | AdSense invalid traffic protection（次词 web analytics with bot detection 放功能区与 FAQ；Flow v2 去掉了 self-hosted，不做自托管） | SoftwareApplication（无 offers）、FAQPage | `docs/seo/2026-12-02-serp.md` |
| `/docs/install-analytics-script` | add analytics script to website（长尾 track custom events javascript · single page app pageviews · exclude bot traffic 各一个 H2） | TechArticle、BreadcrumbList | `docs/seo/2026-12-03-docs-pricing-serp.md` |
| `/pricing` | 品牌导航（Uvmeter pricing；title 带 bot-filtered web analytics） | SoftwareApplication（每个付费价一条 Offer）、FAQPage（计费问答只在这里）、BreadcrumbList | `docs/seo/2026-12-03-docs-pricing-serp.md` |
| `/terms`、`/privacy` | 无（法律文件，只求可收录、可被引用） | BreadcrumbList | — |

FAQPage 全站两组、互不重叠：首页是产品问答，定价页是计费问答。价格与套餐数字只在 `frontend/src/core/billing/plan-catalog.ts`。

⚠ `/terms`、`/privacy`（以及定价页、指南里写到的 200% 上限与邮件提醒）承诺了尚未实现的能力，清单在 `frontend/src/pages/Legal/content.ts`
文件头：这些页面要与那些能力**同版上线**，发版核对时逐条确认。
