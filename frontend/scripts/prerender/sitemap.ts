import { SiteUrl } from '@/core/site/site-url';
import type { PrerenderRoute } from './domain';

/**
 * `dist/client/sitemap.xml`（照 museify）：公开路由清单（`PrerenderRoutes.ALL`）里的每一页，地址是正式站的 canonical。
 * `public/robots.txt` 指向它。原来是 `worker.ts` 现拼的一行首页；改成构建时从同一份清单写，加页时不用再改 Worker。
 *
 * 只写 `<loc>` 和（知道的话）`<lastmod>`：Google 不看 `changefreq` / `priority`；`lastmod` 不填构建日期 ——
 * 每次发版都「全站更新」的 lastmod 会被 Google 判为不可信、整份忽略。
 */
export class Sitemap {
  static render(routes: readonly PrerenderRoute[]): string {
    const urls = routes.map((route) => {
      const lastmod = route.lastmod ? `<lastmod>${route.lastmod}</lastmod>` : '';
      return `  <url><loc>${Sitemap.escape(SiteUrl.canonical(route.path))}</loc>${lastmod}</url>`;
    });
    return ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">', ...urls, '</urlset>', ''].join(
      '\n',
    );
  }

  private static escape(value: string): string {
    return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
  }
}
