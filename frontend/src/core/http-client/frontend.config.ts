import { HttpClientConfig, type HttpResponse } from '@uvmeter/http-client';

/**
 * 本站连后端的配置（照 meme 的 `FrontendHttpClientConfig`，只覆盖与本站有关的项）。
 *
 * - `baseURL` 是同源相对路径 `/api`：生产由 `worker.ts` 原样转发到 Railway 上的 backend，dev 由 Vite 代理转发。
 *   同源是登录态能用的前提：会话在 backend 种的 HttpOnly cookie（`uvmeter_session`，SameSite=Lax、无 Domain）里。
 * - 不加 `Authorization`：浏览器自动带 cookie，前端读不到也不需要读令牌。
 * - 超时 15 秒：人在屏幕前等着，早点失败给出重试入口，比挂满 30 秒好。
 */
export class FrontendHttpClientConfig extends HttpClientConfig {
  override readonly baseURL: string = '/api';
  override readonly timeout = 15000;
  override readonly withCredentials = false;

  override buildHeaders(): Record<string, string> {
    return { 'Content-Type': 'application/json' };
  }

  /** 传输层失败（负码）给一句通用的话；业务失败用后端的 message（后端已写成给用户看的英文）。 */
  override presentFailure(response: HttpResponse<unknown>): string {
    if (response.code < 0) {
      return 'Couldn’t reach the server. Check your connection and try again.';
    }
    return response.message;
  }
}
