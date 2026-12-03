import type { PrerenderRoute } from './domain';

/**
 * 公开、可收录的路由清单（照 museify 的 `PrerenderRoutes`）：`vite build` 预渲染哪几页、sitemap / `llms.txt` / `.md` 写哪几页，
 * 都只从这里读。
 *
 * ## 加一页
 *
 * 1. `src/routes/` 加路由文件（**不写** `ssr: false`：那是应用页的标记），`head()` 用 `PublicHead.of({ path, title, description })`；
 * 2. 往 {@link ALL} 加一条，`config/routes.ts` 也加上；
 * 3. 那一页恰好一个 `<h1>`，至少有一个别的公开页链到它（页头 / 页脚 / 相关页）—— 否则构建检查失败。
 *
 * 1、2 两处漏了 `bun run routes:check`（在 `bun run lint` 里）会报。要登录的页面、登录页、404 **不进这里**（它们是 `noindex` 的 SPA 外壳）。
 *
 * ⚠️ 本文件被 `vite.config.ts` 直接引用：不 import `@/…`（Vite 打包配置文件时不认 tsconfig 的 paths），路径写字面量。
 */
export class PrerenderRoutes {
  /**
   * lastmod 只写真知道哪天变的：安装指南、定价、条款、隐私都是 2026-12-03 写成的（各页 `seo.ts` / `LegalContent` 的 UPDATED，改文时一起改）；
   * 首页文案常随版本小改，不写。
   */
  static readonly ALL: readonly PrerenderRoute[] = [
    { path: '/', h1: 'required' },
    { path: '/docs/install-analytics-script', h1: 'required', lastmod: '2026-12-03' },
    { path: '/pricing', h1: 'required', lastmod: '2026-12-03' },
    { path: '/terms', h1: 'required', lastmod: '2026-12-03' },
    { path: '/privacy', h1: 'required', lastmod: '2026-12-03' },
  ];

  /** 给 `vite.config.ts` 的 `pages`。 */
  static paths(): string[] {
    return PrerenderRoutes.ALL.map((route) => route.path);
  }
}
