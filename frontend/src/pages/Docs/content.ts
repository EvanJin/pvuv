import { EmbedSnippet } from '@/core/site/config';

/**
 * 安装指南的固定文案数据（设计稿 06）。每一条事实都取自 `packages/sdk/src`（config / identity / signals / tracker，2026-12-03），
 * SDK 改了这里要跟着改：`data-site` / `data-spa` / `data-exclude` / `data-api`、`uvmeter.track / identify / reset`、
 * 事件名 ≤ 64 字符、`data-uv-honeypot`、一方 cookie `_hm_vid` 13 个月。
 */
export class DocsContent {
  /** 访客看到的占位 ID（登录后换成所选站点的真 ID）。 */
  static readonly PLACEHOLDER_ID = 'YOUR_SITE_ID';

  /** 左侧「ON THIS PAGE」：与各节的 id 一一对应。 */
  static readonly TOC: ReadonlyArray<{ id: string; label: string }> = [
    { id: 'paste', label: 'Paste the script' },
    { id: 'check', label: 'Check it works' },
    { id: 'events', label: 'Track events' },
    { id: 'users', label: 'Signed-in users' },
    { id: 'spa', label: 'Single-page apps' },
    { id: 'exclude', label: 'Exclude pages' },
    { id: 'honeypot', label: 'Honeypot link' },
    { id: 'domain', label: 'Your own domain' },
    { id: 'cookies', label: 'Cookies' },
    { id: 'reference', label: 'Reference' },
  ];

  /** 末尾的选项表。 */
  static readonly REFERENCE: ReadonlyArray<{ option: string; does: string }> = [
    { option: 'data-site', does: 'Required. Your site’s 8-character ID. Without it nothing is sent.' },
    { option: 'data-spa="false"', does: 'Stop counting address changes in single-page apps as pageviews (on by default).' },
    { option: 'data-exclude', does: 'Comma-separated paths not to track; * matches anything.' },
    { option: 'data-uv-honeypot', does: 'Put on a hidden link: a click on it marks the visit as a bot.' },
    { option: 'uvmeter.track(name, props)', does: 'Record a custom event. Name up to 64 characters.' },
    { option: 'uvmeter.identify(id)', does: 'Attach your own user ID to this visitor’s next events.' },
    { option: 'uvmeter.reset()', does: 'Forget the user ID and start a new session (on sign-out).' },
  ];

  static readonly TRACK_CODE = "uvmeter.track('signup', { plan: 'free' });";
  static readonly IDENTIFY_CODE = "uvmeter.identify('user_8213');   // after sign-in\nuvmeter.reset();                 // after sign-out";
  static readonly EXCLUDE_CODE = 'data-exclude="/admin/*,/preview/*"';
  static readonly HONEYPOT_CODE =
    '<a href="/uv-trap" data-uv-honeypot rel="nofollow" tabindex="-1"\n   aria-hidden="true" style="position:absolute;left:-9999px"></a>';

  /**
   * 粘贴用的嵌入代码，折成两行好读（与控制台 `EmbedSnippet.forSite` 的一行版是同一个标签）。
   * @param siteId 站点 ID 或占位符
   */
  static embed(siteId: string): string {
    return `<script defer src="${EmbedSnippet.SRC}"\n        data-site="${siteId}"></script>`;
  }

  /**
   * 关掉 SPA 计数的写法。
   * @param siteId 站点 ID 或占位符
   */
  static embedNoSpa(siteId: string): string {
    return `<script defer src="${EmbedSnippet.SRC}" data-site="${siteId}"\n        data-spa="false"></script>`;
  }
}
