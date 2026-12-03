/**
 * 站点级常量与构建期变量的唯一读取处。
 *
 * 构建期变量由 `vite.config.ts` 的 `define` 编进 JS；这里给出缺省值，让本地开发不配也能跑：
 * - `PUBLIC_ORIGIN`：站点正式地址，canonical 与结构化数据用。主站域名已定为 `uvmeter.ai`（2026-12-03，设计稿 Design notes › OPEN 1），
 *   缺省即正式值，与前端 `wrangler.json` 的 `CANONICAL_HOST` 一致；`make deploy-frontend` 仍要求在 `docker/.env.deploy` 里显式写一遍。
 * - `INGEST_ORIGIN`：嵌入代码里 insight.js 的源（边缘 Worker 的域名）。上报域名已定（2026-12-03），缺省即正式值
 *   `https://in.uvmeter.ai`，与边缘 `wrangler.toml` 的 routes 一致；本地联调开发版边缘时用构建期变量覆盖。
 * - `GOOGLE_CLIENT_ID`：空串表示没配，登录页直接显示「Google 登录未配置」（设计稿 02e）。
 */
export class SiteConfig {
  /**
   * 产品名（2026-12-02 由 Humanmeter 改名，2026-12-03 定为 Uvmeter）。界面、title、结构化数据一律引用这里，不要写死字面量。
   * 显示写法是「Uvmeter」；技术标识符（域名、Worker 名、`window.uvmeter`）一律全小写 `uvmeter`。
   */
  static readonly NAME = 'Uvmeter';
  static readonly PUBLIC_ORIGIN = process.env.UVMETER_APP_PUBLIC_ORIGIN || 'https://uvmeter.ai';
  static readonly INGEST_ORIGIN = process.env.UVMETER_APP_INGEST_ORIGIN || 'https://in.uvmeter.ai';
  static readonly GOOGLE_CLIENT_ID = process.env.UVMETER_APP_GOOGLE_CLIENT_ID || '';
  /** 浏览器地址栏 / 手机状态栏颜色 = 页面底色 ground。 */
  static readonly THEME_COLOR = '#0e1116';
}

/** 站点的嵌入代码：一行 script，上报地址由 insight.js 取自己的源（设计稿 03g 的决定，SDK 照此实现）。 */
export class EmbedSnippet {
  static forSite(siteId: string): string {
    return `<script defer src="${SiteConfig.INGEST_ORIGIN}/insight.js" data-site="${siteId}"></script>`;
  }
}
