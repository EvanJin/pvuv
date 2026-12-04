import { HttpClient, type HttpResponse } from '@uvmeter/http-client';
import { inject, injectable } from '@uvmeter/ioc';
import { LogoutSchema, type Session, SessionSchema } from '@/repositories/auth/schema';
import { BaseRepository } from '@/repositories/base.repository';

/** auth 接口的路径。 */
class AuthApi {
  static readonly GOOGLE = '/auth/google';
  static readonly LOGOUT = '/auth/logout';
  static readonly ME = '/auth/me';
}

/**
 * 登录接口调用层：拼 path、挂 schema、原样透传信封，不存状态、不判业务语义（那是 `AuthStore` 的事）。
 * **完全不碰令牌**：会话在 backend 种的 HttpOnly cookie 里。
 */
@injectable()
export class AuthRepository extends BaseRepository {
  constructor(@inject(HttpClient) http: HttpClient) {
    super(http);
  }

  /** Google 换码登录。`serial`：响应种下会话 cookie，之后的请求都靠它，不能与它并发出发（meme 的做法）。 */
  loginWithGoogle(code: string, redirectUri: string): Promise<HttpResponse<Session>> {
    return this.http.post(AuthApi.GOOGLE, { code, redirect_uri: redirectUri }, { mode: 'serial', schema: SessionSchema });
  }

  logout() {
    return this.http.post(AuthApi.LOGOUT, {}, { schema: LogoutSchema });
  }

  /** 当前用户与免费内测开关。免登录：访客回 `user: null`，不是 401。 */
  me(): Promise<HttpResponse<Session>> {
    return this.http.get(AuthApi.ME, { schema: SessionSchema });
  }
}
