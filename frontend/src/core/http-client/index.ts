import { AxiosTransport, HttpClient, RequestQueue } from '@uvmeter/http-client';
import { FrontendHttpClientConfig } from '@/core/http-client/frontend.config';
import { ServerHttp } from '@/core/http-client/server';
import { SessionExpiry } from '@/core/http-client/session-expiry';

/**
 * HTTP 客户端的建法。repository 经 DI 拿到它（`stores/index.ts` 把它绑成 `HttpClient` 的常量值），页面与 store 不直接用。
 *
 * - **浏览器**：模块级单例，单用户、与页面同生命周期；会话失效经 `SessionExpiry` 通知 `AuthStore`。
 * - **服务端**（构建期预渲染、开发服务器、线上 Worker 的实时 SSR）：每棵 store 树一个新的 `ServerHttp`（直接打后端、匿名）。
 */
export class Http {
  private static browser: HttpClient | undefined;

  static client(): HttpClient {
    if (typeof window === 'undefined') return ServerHttp.create();
    if (!Http.browser) {
      Http.browser = new HttpClient(new FrontendHttpClientConfig(), new AxiosTransport(), new RequestQueue(), new SessionExpiry());
    }
    return Http.browser;
  }
}
