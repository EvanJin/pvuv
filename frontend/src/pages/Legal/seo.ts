import { SiteConfig } from '@/core/site/config';
import { PublicHead } from '@/core/site/public-head';
import { StructuredData } from '@/core/site/structured-data';
import { LegalContent, type LegalDoc } from '@/pages/Legal/content';

/**
 * 条款 / 隐私的 `<head>`（设计稿 08 / 09 文件头）：title「Terms of Service — Uvmeter」「Privacy Policy — Uvmeter」；
 * description = 页面第一段（一句话说清这份文件管什么）；结构化数据只有 BreadcrumbList，不加 FAQPage。
 */
export class LegalSeo {
  /** @param doc 哪一份文件 */
  static head(doc: LegalDoc) {
    const legal = LegalContent.of(doc);
    return PublicHead.of({
      path: legal.path,
      title: `${legal.title} — ${SiteConfig.NAME}`,
      description: legal.intro,
      jsonLd: [StructuredData.breadcrumb([{ name: legal.title, path: legal.path }])],
    });
  }
}
