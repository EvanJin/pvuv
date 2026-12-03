/**
 * 站点级常量与构建期变量的唯一读取处。
 *
 * 构建期变量由 `vite.config.ts` 的 `define` 编进 JS；这里给出缺省值，让本地开发不配也能跑。
 * 正式站的地址不在这里：它是写死的事实，在无依赖的 `core/site/domain.ts`（`SiteDomain`），Worker 与构建脚本也要读。
 * - `INGEST_ORIGIN`：嵌入代码里 insight.js 的源（边缘 Worker 的域名）。上报域名已定（2026-12-03），缺省即正式值
 *   `https://in.uvmeter.ai`，与边缘 `wrangler.toml` 的 routes 一致；本地联调开发版边缘时用构建期变量覆盖。
 * - `GOOGLE_CLIENT_ID`：空串表示没配，登录页直接显示「Google 登录未配置」（设计稿 02e）。
 * - `SELF_SITE_ID`：本站自己在 Uvmeter 里的站点 ID（2026-12-03 起本站也用自己统计）。**缺省为空 = 不挂统计脚本**：
 *   只有发布构建（`docker/.env.deploy`）给值，本地开发与预览不会把 localhost 的访问记进线上统计。
 */
export class SiteConfig {
  /**
   * 产品名（2026-12-02 由 Humanmeter 改名，2026-12-03 定为 Uvmeter）。界面、title、结构化数据一律引用这里，不要写死字面量。
   * 显示写法是「Uvmeter」；技术标识符（域名、Worker 名、`window.uvmeter`）一律全小写 `uvmeter`。
   */
  static readonly NAME = 'Uvmeter';
  /** 对外联系邮箱（2026-12-03 产品负责人定，条款与隐私的联系方式、页脚、各处「出问题时找我们」都用它）。 */
  static readonly SUPPORT_EMAIL = 'support@uvmeter.ai';
  static readonly INGEST_ORIGIN = process.env.UVMETER_APP_INGEST_ORIGIN || 'https://in.uvmeter.ai';
  static readonly GOOGLE_CLIENT_ID = process.env.UVMETER_APP_GOOGLE_CLIENT_ID || '';
  static readonly SELF_SITE_ID = process.env.UVMETER_APP_SELF_SITE_ID || '';
  /** 浏览器地址栏 / 手机状态栏颜色 = 页面底色 ground。 */
  static readonly THEME_COLOR = '#100e17';
}

/** 站点的嵌入代码：一行 script，上报地址由 insight.js 取自己的源（设计稿 03g 的决定，SDK 照此实现）。 */
export class EmbedSnippet {
  /** insight.js 的地址：给用户的嵌入代码与本站自己挂的脚本共用，保证两边一致。 */
  static readonly SRC = `${SiteConfig.INGEST_ORIGIN}/insight.js`;

  static forSite(siteId: string): string {
    return `<script defer src="${EmbedSnippet.SRC}" data-site="${siteId}"></script>`;
  }

  /**
   * 本站自己的统计脚本（根路由 `head()` 的 `scripts`，每页的 `<head>` 里都有，含预渲染的首页与 SPA 外壳）。
   * 没配 `SELF_SITE_ID` 时返回空数组，不挂。控制台里切页由 insight.js 自己跟 history 变化记 pageview。
   */
  static selfScripts(): Array<{ src: string; defer: boolean; 'data-site': string }> {
    if (!SiteConfig.SELF_SITE_ID) return [];
    return [{ src: EmbedSnippet.SRC, defer: true, 'data-site': SiteConfig.SELF_SITE_ID }];
  }
}
