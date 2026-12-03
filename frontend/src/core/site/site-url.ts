import { SiteDomain } from '@/core/site/domain';

/**
 * 按 {@link SiteDomain} 拼对外地址。页面 `<head>`（`PublicHead`）、构建后一步（sitemap、`.md`、`llms.txt`）、IndexNow 共用，
 * 规则只在这里写一次（照 museify 的 `SiteUrl`）。
 */
export class SiteUrl {
  /**
   * 某一页的 canonical：正式源 + 路径，**不带查询串与锚点**、去掉尾斜杠（首页除外）。
   * 本站的查询参数都是界面状态，不是另一份内容；留着会让同一页在索引里分裂成几条。
   *
   * @param path 站内路径；带了 `?` / `#` 也会被截掉
   * @returns 正式站的绝对地址
   */
  static canonical(path: string): string {
    const pathname = path.split(/[?#]/)[0] || '/';
    const withSlash = pathname.startsWith('/') ? pathname : `/${pathname}`;
    const trimmed = withSlash.length > 1 ? withSlash.replace(/\/+$/, '') : withSlash;
    return `${SiteDomain.CANONICAL_ORIGIN}${trimmed || '/'}`;
  }

  /**
   * 某一页 Markdown 版本的站内路径（先按 canonical 规整；首页是 `/index.md`）。
   *
   * @param path 站内路径
   * @returns 例如 `/pricing.md`
   */
  static markdownPath(path: string): string {
    const pathname = new URL(SiteUrl.canonical(path)).pathname;
    return pathname === '/' ? SiteDomain.MARKDOWN_HOME : `${pathname}${SiteDomain.MARKDOWN_EXT}`;
  }

  /** 某一页 Markdown 版本的正式站绝对地址（`<link rel="alternate">` 与 `llms.txt` 用）。 */
  static markdown(path: string): string {
    return SiteUrl.absolute(SiteUrl.markdownPath(path));
  }

  /** 站内资源的绝对地址；已经是绝对地址的原样返回。 */
  static absolute(path: string): string {
    if (/^https?:\/\//.test(path)) return path;
    return `${SiteDomain.CANONICAL_ORIGIN}${path.startsWith('/') ? path : `/${path}`}`;
  }
}
