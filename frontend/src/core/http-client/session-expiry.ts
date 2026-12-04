import type { HttpResponse, SessionRecovery } from '@uvmeter/http-client';

/**
 * 会话失效的处理：只通知、不恢复。
 *
 * 后端没有 refresh（单个不透明会话令牌，见 `crates/uvmeter-server/src/modules/auth/mod.rs`），会话过期或在别处登出后，
 * 任何接口都会回信封码 401。这里在传输层统一认出它，通知 `AuthStore` 置为未登录，控制台外壳随即送去登录页；
 * 不在每个 store 里各判一遍 401（meme 也是把会话失效收在传输层，理由相同：它是横切的）。
 *
 * `/auth/me` 2026-12-04 起对访客回 200 + `user: null`，不再回 401；仍留在豁免里，是为了 backend 先于前端发版之前、
 * 旧 backend 回 401 的那段时间不把访客当成「会话失效」。`/auth/logout` 本身就是在登出。
 */
export class SessionExpiry implements SessionRecovery {
  private static readonly NOT_SIGNED_IN = 401;
  private static readonly EXEMPT = new Set(['/auth/me', '/auth/logout', '/auth/google']);
  private static listeners: Array<() => void> = [];

  /** 订阅「会话失效」。返回取消订阅的函数。 */
  static onExpired(listener: () => void): () => void {
    SessionExpiry.listeners.push(listener);
    return () => {
      SessionExpiry.listeners = SessionExpiry.listeners.filter((item) => item !== listener);
    };
  }

  isSessionExpired(res: HttpResponse<unknown>, path: string): boolean {
    return res.code === SessionExpiry.NOT_SIGNED_IN && !SessionExpiry.EXEMPT.has(path);
  }

  /** 不重放原请求：通知订阅者后返回 false，失效响应原样交给业务层。 */
  async recover(): Promise<boolean> {
    for (const listener of SessionExpiry.listeners) listener();
    return false;
  }
}
