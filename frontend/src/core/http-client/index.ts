import { AxiosTransport, HttpClient, NoSessionRecovery, RequestQueue } from '@uvmeter/http-client';
import { FrontendHttpClientConfig } from '@/core/http-client/frontend.config';
import { SessionExpiry } from '@/core/http-client/session-expiry';

/**
 * HTTP 客户端的建法。repository 经 DI 拿到它（`stores/index.ts` 把它绑成 `HttpClient` 的常量值），页面与 store 不直接用。
 *
 * - **浏览器**：模块级单例，单用户、与页面同生命周期；会话失效经 `SessionExpiry` 通知 `AuthStore`。
 * - **服务端**（构建期预渲染）：每棵 store 树一个新的，避免跨请求共享闸门（预渲染的公开页本来也不发请求，
 *   所以不挂会话处理）。
 */
export class Http {
  private static browser: HttpClient | undefined;

  static client(): HttpClient {
    if (typeof window === 'undefined') {
      return new HttpClient(new FrontendHttpClientConfig(), new AxiosTransport(), new RequestQueue(), new NoSessionRecovery());
    }
    if (!Http.browser) {
      Http.browser = new HttpClient(new FrontendHttpClientConfig(), new AxiosTransport(), new RequestQueue(), new SessionExpiry());
    }
    return Http.browser;
  }
}
