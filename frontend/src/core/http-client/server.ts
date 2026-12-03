import { FetchTransport, HttpClient, NoSessionRecovery, RequestQueue } from '@uvmeter/http-client';
import { FrontendHttpClientConfig } from '@/core/http-client/frontend.config';
import { SiteDomain } from '@/core/site/domain';

/**
 * 服务端渲染用的网关配置：服务端没有同源的 `/api`（浏览器的相对地址在这里不成立），直接打后端。
 */
class ServerHttpClientConfig extends FrontendHttpClientConfig {
  override readonly baseURL = `${ServerHttp.origin()}/api`;
}

/**
 * 服务端渲染时的 HTTP 客户端（照 museify 的 `ServerHttp`）。**每棵 store 树新建一个**：服务端同一进程替许多访客渲染，
 * 单例会让闸门与状态跨请求共享。只做匿名请求：不带访客的 cookie（实时 SSR 的页面进边缘缓存、人人共用，见 `worker.ts` 的 `PageRenderer`）。
 *
 * 传输用 `FetchTransport`：axios 在 workerd 里要么没有 Node 适配器、要么 fetch 适配器带 `cache: 'default'` 被拒（museify 实测）。
 */
export class ServerHttp {
  static create(): HttpClient {
    return new HttpClient(new ServerHttpClientConfig(), new FetchTransport(), new RequestQueue(), new NoSessionRecovery());
  }

  /**
   * 这次是不是线上 Worker 里的实时 SSR（`wrangler.json` 的 vars 给了 `SSR_API_ORIGIN`）。将来公开页的 loader 拉数据时用它判断：
   * 实时 SSR 里拉不到就让渲染失败（Worker 退回预渲染那份、不缓存缺数据的页），构建期预渲染与开发服务器照旧「拉不到就留空」。
   * 浏览器里恒为 false。
   */
  static isRuntimeSsr(): boolean {
    return typeof window === 'undefined' && Boolean(process.env.SSR_API_ORIGIN);
  }

  /**
   * 后端的源：
   * - 线上 Worker 的实时 SSR：`SSR_API_ORIGIN`（`https://api.uvmeter.ai`），直接打后端，不绕回本站的 `/api`（那会再进一次本 Worker）；
   * - 开发服务器（compose 的 frontend 容器）：与浏览器经代理到的同一个后端（`FRONTEND_PROXY_TARGET`，缺省 `http://backend:15200`）；
   * - 构建期预渲染：正式站。
   */
  static origin(): string {
    if (process.env.SSR_API_ORIGIN) return process.env.SSR_API_ORIGIN;
    if (import.meta.env.DEV) return process.env.FRONTEND_PROXY_TARGET ?? 'http://backend:15200';
    return SiteDomain.CANONICAL_ORIGIN;
  }
}
