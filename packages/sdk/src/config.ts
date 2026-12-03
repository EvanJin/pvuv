/**
 * 从嵌入的 script 标签读配置。
 *
 * 嵌入代码只有一行：`<script defer src="https://in.uvmeter.ai/insight.js" data-site="k7Qm2xPa"></script>`。
 * 上报地址默认是**脚本自己的源** + `/in`（insight.js 与 /in 由同一个边缘 Worker 提供），站长没有第二个地址可填错
 * （设计稿 Flow v1 · 03g 的决定）。可选属性：
 *
 * - `data-api`：上报到别的源，用于第一方反代（把脚本和上报都挂到站长自己的域名下，躲开拦截列表）；
 * - `data-spa="false"`：关掉 SPA 路由监听（默认开：给非 SPA 站点打补丁也无害）；
 * - `data-exclude="/admin/*,/preview/*"`：这些路径不上报，`*` 匹配任意字符。
 */
export class SdkConfig {
  private constructor(
    readonly siteId: string,
    readonly endpoint: string,
    readonly spa: boolean,
    private readonly excludes: RegExp[],
  ) {}

  /** 站点 ID 规则与边缘的 `IngestEvent::validate` 一致：8 位字母数字。 */
  private static readonly SITE_ID = /^[A-Za-z0-9]{8}$/;

  /**
   * @param script - 当前脚本（`document.currentScript`；`defer` 的经典脚本执行时它有值）
   * @returns 配置；缺站点 ID 或格式不对时返回 null，整个 SDK 不启动（只打一条 warn，不影响宿主页面）
   */
  static fromScript(script: HTMLScriptElement | null): SdkConfig | null {
    if (!script) {
      return null;
    }
    const siteId = script.dataset.site ?? '';
    if (!SdkConfig.SITE_ID.test(siteId)) {
      console.warn('[uvmeter] data-site is missing or invalid; tracking is off.');
      return null;
    }
    const origin = script.dataset.api ?? new URL(script.src, location.href).origin;
    const endpoint = new URL('/in', origin).href;
    const excludes = (script.dataset.exclude ?? '')
      .split(',')
      .map((glob) => glob.trim())
      .filter((glob) => glob.length > 0)
      .map((glob) => SdkConfig.globToRegExp(glob));
    return new SdkConfig(siteId, endpoint, script.dataset.spa !== 'false', excludes);
  }

  /** 路径是否在排除名单里。 */
  isExcluded(path: string): boolean {
    return this.excludes.some((pattern) => pattern.test(path));
  }

  /** 只支持 `*` 通配：先转义正则元字符，再把 `*` 换成 `.*`，整串锚定。 */
  private static globToRegExp(glob: string): RegExp {
    const escaped = glob.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
    return new RegExp(`^${escaped}$`);
  }
}
