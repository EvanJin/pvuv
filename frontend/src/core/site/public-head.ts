import { SiteConfig } from '@/core/site/config';
import { SiteUrl } from '@/core/site/site-url';

/** 一个公开页 `<head>` 里各页不同的那几项。 */
export interface PublicHeadInput {
  /** 站内路径，与 `scripts/prerender/routes.ts` 里登记的逐字一致。 */
  readonly path: string;
  readonly title: string;
  /** meta description；构建检查超过 160 字符会警告（搜索结果大约截在那里）。 */
  readonly description: string;
  /** 结构化数据（JSON-LD），每项一个 `<script type="application/ld+json">`。 */
  readonly jsonLd?: readonly object[];
}

/**
 * 公开页（预渲染、可收录）`<head>` 的统一写法，路由的 `head()` 调它。构建后一步（`scripts/prerender/snapshot-check.ts`）逐页核对的
 * 正是这里写出的东西，所以新公开页一律走这里，不各自手写：
 *
 * - canonical 与 og:url = `SiteUrl.canonical(path)`（正式站绝对地址，预览站上也指向正式站）；
 * - `robots: index, follow` 写在 HTML 里；预览域名由 Worker 整站加 `X-Robots-Tag: noindex`（响应头更严，搜索引擎取严的那个）；
 * - `<link rel="alternate" type="text/markdown">` 指向这一页的 `.md`（GEO，构建后一步写出那份文件）。
 */
export class PublicHead {
  /**
   * @param input 这一页的地址、标题、描述与结构化数据
   * @returns TanStack 路由 `head()` 要的对象
   */
  static of(input: PublicHeadInput) {
    const url = SiteUrl.canonical(input.path);
    return {
      meta: [
        { title: input.title },
        { name: 'description', content: input.description },
        { name: 'robots', content: 'index, follow' },
        { property: 'og:type', content: 'website' },
        { property: 'og:site_name', content: SiteConfig.NAME },
        { property: 'og:title', content: input.title },
        { property: 'og:description', content: input.description },
        { property: 'og:url', content: url },
        { name: 'twitter:card', content: 'summary' },
      ],
      links: [
        { rel: 'canonical', href: url },
        { rel: 'alternate', type: 'text/markdown', href: SiteUrl.markdown(input.path) },
      ],
      scripts: (input.jsonLd ?? []).map((data) => ({ type: 'application/ld+json', children: JSON.stringify(data) })),
    };
  }
}
