import { PlanCatalog } from '@/core/billing/plan-catalog';
import { SiteConfig } from '@/core/site/config';
import { PublicHead } from '@/core/site/public-head';
import { StructuredData } from '@/core/site/structured-data';
import { HomeContent } from '@/pages/Home/content';

/**
 * 首页的 `<head>`：SEO 决定见 `docs/seo/2026-12-02-serp.md` 与设计稿 01 Home 的文件头（产品负责人选「AdSense 无效流量防护」作主词）。
 *
 * - title / description / 唯一的 H1 都围绕主词；次词（web analytics with bot detection —— Flow v2 去掉了 self-hosted，因为不做自托管）
 *   只进功能区与 FAQ；
 * - description 是 v2 的（149 字符；v1 那句 177 字符、构建检查一直警告，且写着 Self-hosted）；
 * - 通用的几项（canonical、og、robots、指向 `/index.md` 的 alternate）走 `PublicHead`；
 * - 结构化数据：SoftwareApplication（不写 offers：价格在定价页的结构化数据里，首页不重复）+ FAQPage（与页面同一份 `HomeContent.FAQ`）。
 */
export class HomeSeo {
  static readonly PATH = '/';
  static readonly TITLE = `AdSense Invalid Traffic Protection — ${SiteConfig.NAME}`;
  static readonly DESCRIPTION = `${SiteConfig.NAME} scores every visit for bots, shows where invalid traffic comes from and counts only humans. Free up to ${PlanCatalog.pageviewsText(PlanCatalog.free())} human pageviews a month.`;

  static head() {
    return PublicHead.of({
      path: HomeSeo.PATH,
      title: HomeSeo.TITLE,
      description: HomeSeo.DESCRIPTION,
      jsonLd: [StructuredData.softwareApplication(HomeSeo.PATH, HomeSeo.DESCRIPTION), StructuredData.faqPage(HomeContent.FAQ)],
    });
  }
}
