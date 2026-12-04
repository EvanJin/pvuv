import { HttpClient } from '@uvmeter/http-client';
import { inject, injectable } from '@uvmeter/ioc';
import { makeAutoObservable, runInAction } from 'mobx';
import { SessionExpiry } from '@/core/http-client/session-expiry';
import { AuthRepository } from '@/repositories/auth/auth.repository';
import { AuthErrorCode, type Session, type User } from '@/repositories/auth/schema';
import { GoogleOAuth } from '@/stores/auth/google-oauth';

/**
 * 登录失败的几种情况，与设计稿 02d–02e 对应（登录页按它挑文案）。
 * 设计稿的 02c「Not allowed」已作废：2026-12-03 起任何 Google 账号都能登录，后端不再有允许名单。
 */
export type SignInError = 'unverified' | 'googleFailed' | 'unconfigured';

/**
 * 身份没确认下来：`/auth/me` 传输失败（服务器没响应、断网），不是「没登录」（`resolved` 仍为 false）。
 * 控制台的登录守卫抛它，控制台路由的 `errorComponent` 接住给重试，而不是把已登录的人错送去登录页。
 */
export class ServerUnreachableError extends Error {
  constructor() {
    super('server unreachable while confirming the session');
    this.name = 'ServerUnreachableError';
  }
}

/**
 * 登录态与当前用户。会话级，刻意没有 `dispose`（页面卸载时清掉登录态，顶条会当场变成未登录）。
 *
 * 身份只在浏览器里确认（`ensureResolved`，单飞）：控制台路由的 `beforeLoad` 等它，确认完没登录就送去 `/login`。
 */
@injectable()
export class AuthStore {
  user: User | null = null;
  resolved = false;
  /**
   * 免费内测中（后端 `UVMETER_BILLING__FREE_BETA`，随 `/auth/me` 下发；访客也有）。身份确认之前为 false：
   * 公开页的预渲染是非内测版，确认后再切（与 `EntryLink` 同一个时机），所以内测横幅不进预渲染的 HTML。
   */
  freeBeta = false;
  readonly google = new GoogleOAuth();
  private resolving: Promise<void> | null = null;

  constructor(
    @inject(AuthRepository) private readonly repo: AuthRepository,
    @inject(HttpClient) private readonly http: HttpClient,
  ) {
    makeAutoObservable<AuthStore, 'repo' | 'http' | 'resolving'>(
      this,
      { repo: false, http: false, resolving: false, google: false },
      { autoBind: true },
    );
    // 任何接口回 401（会话过期、在别处登出）都把这里置为未登录；控制台外壳看到后送去登录页
    SessionExpiry.onExpired(() => this.markSignedOut());
  }

  get isLoggedIn(): boolean {
    return this.user !== null;
  }

  /** 头像里的两个字母：名字的首字母，没有名字用邮箱的前两位。 */
  get initials(): string {
    const source = this.user?.name?.trim() || this.user?.email || '';
    const words = source.split(/\s+/).filter(Boolean);
    const letters = words.length >= 2 ? words[0][0] + words[1][0] : source.slice(0, 2);
    return letters.toUpperCase();
  }

  /** 确认一次身份（`GET /auth/me`）。并发调用共享同一次请求；传输失败当作未登录，下次再试。 */
  ensureResolved(): Promise<void> {
    if (this.resolved) return Promise.resolve();
    if (!this.resolving) {
      this.resolving = this.repo.me().then((res) => {
        runInAction(() => {
          this.applySession(this.http.isOk(res) ? res.data : null);
          this.resolved = res.code >= 0;
        });
        this.resolving = null;
      });
    }
    return this.resolving;
  }

  /** 授权码换会话。成功返回 null，失败返回失败种类。 */
  async loginWithGoogle(code: string): Promise<SignInError | null> {
    const res = await this.repo.loginWithGoogle(code, this.google.redirectUri);
    if (this.http.isOk(res)) {
      runInAction(() => {
        this.applySession(res.data);
        this.resolved = true;
      });
      return null;
    }
    return AuthStore.errorOf(res.code);
  }

  /** 登出：后端删会话并清 cookie；不管请求成没成功，本地都当已登出。 */
  async logout(): Promise<void> {
    await this.repo.logout();
    runInAction(() => {
      this.user = null;
      this.resolved = true;
    });
  }

  /** 会话在别处失效（任一接口回 401，经 `SessionExpiry`）。 */
  markSignedOut(): void {
    this.user = null;
    this.resolved = true;
  }

  /**
   * 收下一次登录态响应。传输 / 业务失败（`session` 为 null）时当作访客、开关保持原值：开关是全站的，
   * 一次没取到不该把已经拿到的内测状态改掉。
   * @param session `/auth/me` 或 `/auth/google` 的响应体；失败时为 null
   */
  private applySession(session: Session | null): void {
    this.user = session?.user ?? null;
    if (session) this.freeBeta = session.free_beta;
  }

  private static errorOf(code: number): SignInError {
    switch (code) {
      case AuthErrorCode.EMAIL_UNVERIFIED:
        return 'unverified';
      case AuthErrorCode.GOOGLE_UNCONFIGURED:
        return 'unconfigured';
      default:
        return 'googleFailed';
    }
  }
}
