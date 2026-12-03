import { SiteConfig } from '@/core/site/config';
import { SiteUrl } from '@/core/site/site-url';

/** 一条问答：页面上画的与 FAQPage 结构化数据是同一份（`docs/standards/seo-geo.md` 第 5 条）。 */
export interface FaqItem {
  readonly question: string;
  /** 纯文本答案（结构化数据要纯文本）。 */
  readonly answer: string;
  /** 答案里要做成站内链接的那几个字（必须原样出现在 `answer` 里）与去向；结构化数据里仍是纯文本。 */
  readonly link?: { readonly text: string; readonly to: '/privacy' | '/terms' | '/docs/install-analytics-script' | '/pricing' };
}

/**
 * 公开页的结构化数据（JSON-LD）构造。各页的 `seo.ts` 只给自己的文字，形状在这里写一次：
 * 首页与定价页都要 FAQPage，指南、条款、隐私都要 BreadcrumbList，免得每页各拼一遍、拼出不一样的结构。
 */
export class StructuredData {
  private static readonly CONTEXT = 'https://schema.org';

  /**
   * FAQPage。同一组问答全站只标一处：首页标首页的、定价页标计费的，两组不重叠。
   * @param items 页面上画的那一份问答
   */
  static faqPage(items: readonly FaqItem[]) {
    return {
      '@context': StructuredData.CONTEXT,
      '@type': 'FAQPage',
      mainEntity: items.map((item) => ({
        '@type': 'Question',
        name: item.question,
        acceptedAnswer: { '@type': 'Answer', text: item.answer },
      })),
    };
  }

  /**
   * BreadcrumbList（内页加，`docs/standards/seo-geo.md` 第 5 条）。第一项总是首页。
   * @param trail 首页之后的各级：名字与站内路径
   */
  static breadcrumb(trail: ReadonlyArray<{ name: string; path: string }>) {
    const items = [{ name: SiteConfig.NAME, path: '/' }, ...trail];
    return {
      '@context': StructuredData.CONTEXT,
      '@type': 'BreadcrumbList',
      itemListElement: items.map((item, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        name: item.name,
        item: SiteUrl.canonical(item.path),
      })),
    };
  }

  /**
   * SoftwareApplication。`offers` 只在价格定下来的页面给（定价页）；首页不重复写价格。
   * @param path 这一页的站内路径（`url` 用正式地址）
   * @param description 与 meta description 同一句
   * @param offers 每个付费价一条 Offer；不给就不写 offers
   */
  static softwareApplication(path: string, description: string, offers?: ReadonlyArray<{ name: string; priceUsd: number }>) {
    return {
      '@context': StructuredData.CONTEXT,
      '@type': 'SoftwareApplication',
      name: SiteConfig.NAME,
      url: SiteUrl.canonical(path),
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web',
      description,
      ...(offers
        ? { offers: offers.map((offer) => ({ '@type': 'Offer', name: offer.name, price: offer.priceUsd.toFixed(2), priceCurrency: 'USD' })) }
        : {}),
    };
  }

  /**
   * TechArticle（安装指南）。
   * @param path 这一页的站内路径
   * @param headline 与 H1 同一句
   * @param description 与 meta description 同一句
   * @param dateModified 最后更新日期（ISO，`YYYY-MM-DD`），与页面上写的「Updated」一致
   */
  static techArticle(path: string, headline: string, description: string, dateModified: string) {
    return {
      '@context': StructuredData.CONTEXT,
      '@type': 'TechArticle',
      headline,
      description,
      url: SiteUrl.canonical(path),
      dateModified,
      publisher: { '@type': 'Organization', name: SiteConfig.NAME, url: SiteUrl.canonical('/') },
    };
  }
}
