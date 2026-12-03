import { SiteConfig } from '@/core/site/config';
import { HomeContent } from '@/pages/Home/content';

/**
 * 首页的 `<head>`：SEO 决定见 `docs/seo/2026-12-02-serp.md` 与设计稿 01 Home 的文件头（产品负责人选「AdSense 无效流量防护」作主词）。
 *
 * - title / description / 唯一的 H1 都围绕主词；次词（self-hosted web analytics with bot detection）只进功能区与 FAQ；
 * - canonical 与结构化数据用绝对地址（`SiteConfig.PUBLIC_ORIGIN`，即 `https://uvmeter.ai`）；
 * - 结构化数据：SoftwareApplication + FAQPage（FAQ 与页面同一份，`HomeContent.FAQ`）。
 */
export class HomeSeo {
  static readonly TITLE = `AdSense Invalid Traffic Protection — ${SiteConfig.NAME}`;
  static readonly DESCRIPTION = `${SiteConfig.NAME} scores every visit for bots, shows where invalid traffic comes from, and can load your AdSense code only for visitors it trusts. Self-hosted, privacy-friendly analytics.`;

  static head() {
    const url = `${SiteConfig.PUBLIC_ORIGIN}/`;
    return {
      meta: [
        { title: HomeSeo.TITLE },
        { name: 'description', content: HomeSeo.DESCRIPTION },
        { property: 'og:type', content: 'website' },
        { property: 'og:site_name', content: SiteConfig.NAME },
        { property: 'og:title', content: HomeSeo.TITLE },
        { property: 'og:description', content: HomeSeo.DESCRIPTION },
        { property: 'og:url', content: url },
        { name: 'twitter:card', content: 'summary' },
      ],
      links: [{ rel: 'canonical', href: url }],
      scripts: [
        { type: 'application/ld+json', children: JSON.stringify(HomeSeo.softwareApplication(url)) },
        { type: 'application/ld+json', children: JSON.stringify(HomeSeo.faqPage()) },
      ],
    };
  }

  private static softwareApplication(url: string) {
    return {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: SiteConfig.NAME,
      url,
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web',
      description: HomeSeo.DESCRIPTION,
      // 刻意不写 offers / price：收不收费还没定（Design notes › NOT IN V1），结构化数据里不替产品做承诺
    };
  }

  private static faqPage() {
    return {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: HomeContent.FAQ.map((item) => ({
        '@type': 'Question',
        name: item.question,
        acceptedAnswer: { '@type': 'Answer', text: item.answer },
      })),
    };
  }
}
