import { SiteConfig } from '@/core/site/config';

/** 回调页从地址里读出的结果。 */
export type GoogleCallback = { kind: 'code'; code: string; redirect: string } | { kind: 'cancelled' } | { kind: 'invalid' };

/**
 * Google OAuth 授权码流程的浏览器这一半（照 meme 的 `GoogleOAuthStore`，去掉了 One Tap 与邀请码）。
 *
 * - 授权地址：`response_type=code`、`scope=openid email profile`、`prompt=select_account`；
 * - **回调地址是 `{当前源}/oauth/callback`**，必须与 Google 控制台登记、以及后端 `UVMETER_AUTH__APP_BASE_URL` 拼出的地址
 *   **逐字一致**（后端会比对，防止把授权码换给别的站点）；
 * - CSRF 用 `state`：随机值存 sessionStorage，回调时比对，**读一次就清掉**（不管成没成功）。
 */
export class GoogleOAuth {
  private static readonly STATE_KEY = 'hm.google_oauth.state';
  private static readonly REDIRECT_KEY = 'hm.google_oauth.redirect';
  private static readonly AUTHORIZE_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
  /** 登录后默认去的地方。 */
  static readonly DEFAULT_REDIRECT = '/sites';

  get configured(): boolean {
    return SiteConfig.GOOGLE_CLIENT_ID !== '';
  }

  get redirectUri(): string {
    return `${window.location.origin}/oauth/callback`;
  }

  /** 跳去 Google。`redirectAfter` 是登录成功后回到的站内地址。 */
  start(redirectAfter: string): void {
    const state = crypto.randomUUID();
    sessionStorage.setItem(GoogleOAuth.STATE_KEY, state);
    sessionStorage.setItem(GoogleOAuth.REDIRECT_KEY, GoogleOAuth.safeRedirect(redirectAfter));
    const params = new URLSearchParams({
      client_id: SiteConfig.GOOGLE_CLIENT_ID,
      redirect_uri: this.redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      prompt: 'select_account',
    });
    window.location.assign(`${GoogleOAuth.AUTHORIZE_URL}?${params}`);
  }

  /** 读回调地址上的参数。state 对不上（被伪造、或在别的标签页开始的）一律当无效。 */
  consume(search: string): GoogleCallback {
    const params = new URLSearchParams(search);
    const expected = sessionStorage.getItem(GoogleOAuth.STATE_KEY);
    const redirect = sessionStorage.getItem(GoogleOAuth.REDIRECT_KEY) ?? GoogleOAuth.DEFAULT_REDIRECT;
    sessionStorage.removeItem(GoogleOAuth.STATE_KEY);
    sessionStorage.removeItem(GoogleOAuth.REDIRECT_KEY);
    if (params.get('error')) {
      return { kind: 'cancelled' };
    }
    const code = params.get('code');
    if (!code || !expected || params.get('state') !== expected) {
      return { kind: 'invalid' };
    }
    return { kind: 'code', code, redirect };
  }

  /** 只允许站内路径，防止 `?redirect=https://evil` 这类开放跳转。 */
  private static safeRedirect(path: string): string {
    return path.startsWith('/') && !path.startsWith('//') ? path : GoogleOAuth.DEFAULT_REDIRECT;
  }
}
