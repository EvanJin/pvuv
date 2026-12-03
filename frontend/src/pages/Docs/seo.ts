import { SiteConfig } from '@/core/site/config';
import { PublicHead } from '@/core/site/public-head';
import { StructuredData } from '@/core/site/structured-data';

/**
 * 安装指南的 `<head>`（设计稿 06 Install guide 文件头；选词见 `docs/seo/2026-12-03-docs-pricing-serp.md`：第一页全是各家的
 * 安装文档、小厂也有，没有榜单文，所以文档页能排上去）。
 *
 * - 主词 add analytics script to website 进 title 与 H1；长尾（track custom events javascript · single page app pageviews ·
 *   exclude bot traffic from website analytics）各做一个 H2，问句形式；
 * - 结构化数据：TechArticle + BreadcrumbList。**不加 FAQPage**：这些 H2 是操作指南不是问答，且首页与定价页已各有一组问答。
 */
export class DocsSeo {
  static readonly PATH = '/docs/install-analytics-script';
  static readonly TITLE = `How to Add an Analytics Script to Your Website — ${SiteConfig.NAME}`;
  static readonly H1 = `Add the ${SiteConfig.NAME} analytics script to your website`;
  static readonly DESCRIPTION = `Add one script tag to count real visitors. ${SiteConfig.NAME} labels every pageview clean, suspect, bot or crawler at the edge. Custom events, SPAs, exclusions.`;
  /** 内容最后一次实质改动的日期：页面上的「Updated」、TechArticle 的 dateModified、sitemap 的 lastmod 三处一致，改文时一起改。 */
  static readonly UPDATED = '2026-12-03';

  static head() {
    return PublicHead.of({
      path: DocsSeo.PATH,
      title: DocsSeo.TITLE,
      description: DocsSeo.DESCRIPTION,
      jsonLd: [
        StructuredData.techArticle(DocsSeo.PATH, DocsSeo.H1, DocsSeo.DESCRIPTION, DocsSeo.UPDATED),
        // 只有「首页 › 安装指南」两级：页面上写的「Docs」没有自己的页（BreadcrumbList 每级都要一个地址），所以不进结构化数据
        StructuredData.breadcrumb([{ name: 'Install guide', path: DocsSeo.PATH }]),
      ],
    });
  }
}
