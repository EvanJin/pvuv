/**
 * 构建后一步（`bun scripts/prerender/index.ts`，接在 `vite build` 后面）的类型与常量（照 museify 的 `scripts/prerender/domain.ts`）。
 * 公开页本身由 TanStack Start 在 `vite build` 里预渲染（`vite.config.ts`）；这一步读那些 HTML，做构建检查、写 Markdown 版本、
 * sitemap 与 `llms.txt`，见 `index.ts` 的 `PostBuild`。
 *
 * ⚠️ 本文件也被 `vite.config.ts` 间接引用（经 `routes.ts`）：不 import `@/…`（Vite 打包配置文件时不认 tsconfig 的 paths）。
 */

/** 一页的 `<h1>` 规则：`required` 不是恰好一个就让构建失败；`warn` 只报警告。 */
export type H1Rule = 'required' | 'warn';

/** 公开路由清单里的一条（清单在 `routes.ts`）。 */
export interface PrerenderRoute {
  /** 站内路径，与 `src/routes` 的文件路由、`config/routes.ts` 逐字一致。 */
  readonly path: string;
  readonly h1: H1Rule;
  /** sitemap 的 `<lastmod>`（`YYYY-MM-DD`）。只在真知道内容哪天变的页面写，别填构建日期（每次发版都变的 lastmod 会被 Google 整份忽略）。 */
  readonly lastmod?: string;
}

/** 预渲染出的一页（读自 `dist/client/<path>/index.html`）。 */
export interface CapturedPage {
  readonly path: string;
  /** `<title>` 的文字。 */
  readonly title: string;
  /** meta description。 */
  readonly description: string;
  /** 整份 HTML。 */
  readonly html: string;
  /** 从这一页 `<main>` 的 DOM 转出的 Markdown 正文（不含 YAML 头；规则见 `PageMarkdown`）。 */
  readonly markdown: string;
}

/** 构建检查的一条结果。 */
export interface CheckIssue {
  readonly path: string;
  readonly level: 'error' | 'warn';
  readonly message: string;
}

/** 发布前写下、发布后提交给 IndexNow 的待报清单（`dist/indexnow-pending.json`，见 `scripts/seo/indexnow.ts`）。 */
export interface IndexNowPending {
  readonly comparedAt: string;
  readonly urls: readonly string[];
}

/** 构建后一步的固定参数。 */
export class PrerenderSettings {
  /** 产物里浏览器那一半的目录（TanStack Start 的 `dist/client`，也是 `wrangler.json` 的静态资源目录）。 */
  static readonly CLIENT_DIR = 'dist/client';

  /** 转 Markdown 时的视口（桌面；只影响按 display 判断块 / 行内的那几条媒体查询）。 */
  static readonly VIEWPORT = { width: 1440, height: 900 } as const;

  /** 搜索结果里 description 大约显示到这里；超过只警告。 */
  static readonly DESCRIPTION_MAX = 160;
}
