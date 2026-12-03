import { SiteConfig } from '@/core/site/config';
import { SiteDomain } from '@/core/site/domain';
import { SiteUrl } from '@/core/site/site-url';
import { HomeSeo } from '@/pages/Home/seo';
import type { CapturedPage } from './domain';

/**
 * `llms.txt` 与 `llms-full.txt`（llmstxt.org 的提案，GEO），照 museify 的 `LlmsTxt`，去掉它的价格与目录那几节（本站还没有）。
 *
 * - `llms.txt`：H1 站名 + 引用块一句话（取首页的 meta description，与页面同一份）+ 几条要点 + 每个公开页的 `.md` 链接与简介；
 * - `llms-full.txt`：同一个开头，后面是每页 Markdown 全文，各页之间 `---` 隔开，每页标出正式地址。
 *
 * 要点只写页面上已经说过的事实，诚实规则同首页（`HomeContent` 的文件头）：不承诺、不点名竞品、还没做的标出来。
 */
export class LlmsTxt {
  /** 每条都是首页上已经写着的话；改首页的这些说法时这里一起改。 */
  private static readonly FACTS: readonly string[] = [
    'Scores every visit as clean, suspect, bot or crawler; all numbers count clean pageviews only, and excluded traffic is shown separately.',
    'Self-hosted: runs on your own Cloudflare account and PostgreSQL database; visits are collected at the edge and stored only where you run it.',
    'Installs with one script tag.',
    'Loading AdSense only for trusted visitors (the ad guard) is not available yet and is marked “Soon” on the site. It never edits the AdSense code, and loads ads as usual if anything goes wrong.',
    `${SiteConfig.NAME} cannot guarantee an AdSense account won’t be suspended; Google makes that decision.`,
  ];

  static render(pages: readonly CapturedPage[]): string {
    const links = pages.map((page) => `- [${LlmsTxt.label(page)}](${SiteUrl.markdown(page.path)}): ${page.description.trim()}`);
    return [
      ...LlmsTxt.head(),
      '## Pages',
      '',
      ...links,
      '',
      '## Optional',
      '',
      `- [Full text of every page](${SiteUrl.absolute(SiteDomain.LLMS_FULL_PATH)}): all public pages above as one Markdown file`,
      '',
    ].join('\n');
  }

  static renderFull(pages: readonly CapturedPage[]): string {
    const sections = pages.map((page) => `Source: ${SiteUrl.canonical(page.path)}\n\n${page.markdown}`);
    return `${LlmsTxt.head().join('\n')}\n${sections.map((section) => `---\n\n${section}\n`).join('\n')}`;
  }

  /** 两份文件共用的开头：站名、一句话、要点。 */
  private static head(): string[] {
    return [`# ${SiteConfig.NAME}`, '', `> ${HomeSeo.DESCRIPTION}`, '', ...LlmsTxt.FACTS.map((fact) => `- ${fact}`), ''];
  }

  /** 链接文字：`<title>` 去掉「— 站名」的尾巴。 */
  private static label(page: CapturedPage): string {
    return page.title.replace(new RegExp(`\\s*[—|-]\\s*${SiteConfig.NAME}$`), '').trim() || SiteConfig.NAME;
  }
}
