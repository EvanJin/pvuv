import { PlanCatalog } from '@/core/billing/plan-catalog';
import { SiteConfig } from '@/core/site/config';
import { PublicHead } from '@/core/site/public-head';
import { StructuredData } from '@/core/site/structured-data';
import { PricingContent } from '@/pages/Pricing/content';

/**
 * 定价页的 `<head>`（设计稿 07 文件头；`docs/seo/2026-12-03-docs-pricing-serp.md`：品牌导航型页面）。
 *
 * - title 带类别词 bot-filtered web analytics，H1 就是「Uvmeter pricing」；description 137 字符，数字取 `PlanCatalog`；
 * - 结构化数据：SoftwareApplication，每个付费价（月 / 年）一条 Offer（价格已定，2026-12-03）+ FAQPage（计费问答只在这一页）。
 */
export class PricingSeo {
  static readonly PATH = '/pricing';
  static readonly TITLE = `Pricing for Bot-Filtered Web Analytics — ${SiteConfig.NAME}`;
  static readonly DESCRIPTION = `Free up to ${PlanCatalog.pageviewsText(PlanCatalog.free())} human pageviews a month. Paid plans from $${PlanCatalog.cheapestPaid().monthUsd}. ${SiteConfig.NAME} counts only real visitors, so bots and crawlers are never billed.`;
  /** 价格与规则最后一次改的日期（sitemap 的 lastmod）。 */
  static readonly UPDATED = '2026-12-03';

  static head() {
    const offers = PlanCatalog.PLANS.filter((plan) => plan.monthUsd > 0).flatMap((plan) => [
      { name: `${plan.name} (monthly)`, priceUsd: plan.monthUsd },
      { name: `${plan.name} (yearly)`, priceUsd: plan.yearUsd },
    ]);
    return PublicHead.of({
      path: PricingSeo.PATH,
      title: PricingSeo.TITLE,
      description: PricingSeo.DESCRIPTION,
      jsonLd: [
        StructuredData.softwareApplication(PricingSeo.PATH, PricingSeo.DESCRIPTION, offers),
        StructuredData.faqPage(PricingContent.FAQ),
        StructuredData.breadcrumb([{ name: 'Pricing', path: PricingSeo.PATH }]),
      ],
    });
  }
}
