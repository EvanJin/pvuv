/**
 * 应用的全部地址（纯数据，没有依赖；照 museify 的 `config/routes.ts`）。**路由本身在 `src/routes/` 的文件路由里**，这份清单只给
 * `worker.ts` 用：不是静态文件的请求，地址在清单里就回 SPA 外壳（200），不在就回外壳但状态码 404（客户端画 404 页）。
 *
 * 新加 / 改一条路由时两处一起改（`src/routes/` 与这里），地址逐字一致；`bun run routes:check`（在 `bun run lint` 里）机械核对。
 * `:siteId` 是一段参数。公开页（`/`）也列在这里：它是文件，Worker 本来就直出，列上是为了这份清单就是「全部地址」。
 */
const routes: readonly string[] = [
  '/',
  '/docs/install-analytics-script',
  '/pricing',
  '/terms',
  '/privacy',
  '/login',
  '/oauth/callback',
  '/sites',
  '/sites/:siteId',
  '/sites/:siteId/settings',
];

export default routes;
