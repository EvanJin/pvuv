import { redirect } from '@tanstack/react-router';
import type { SignInError } from '@/stores/auth';
import type { RouterContext } from '@/routes/-domain';

/** `/login` 的查询参数：登录后回到哪（站内路径）、上一次失败的原因（回调页带过来）。 */
export interface LoginSearch {
  redirect?: string;
  error?: SignInError;
}

/**
 * 路由守卫（判断放在拥有「是否登录」这个事实的地方：路由进入前，而不是每个页面开头各判一次）。
 */
export class RouteGuards {
  private static readonly ERRORS: readonly SignInError[] = ['notAllowed', 'unverified', 'googleFailed', 'unconfigured'];

  /** 控制台：等身份确认；没登录 → `/login?redirect=当前地址`（replace，不在历史里留一格）。 */
  static async requireSignIn({ context, location }: { context: RouterContext; location: { href: string } }): Promise<void> {
    await context.stores.auth.ensureResolved();
    if (!context.stores.auth.isLoggedIn) {
      throw redirect({ to: '/login', search: { redirect: location.href }, replace: true });
    }
  }

  /** 登录页：已登录的人直接送去控制台（或 redirect 指的地方）。 */
  static async guestOnly({ context, search }: { context: RouterContext; search: LoginSearch }): Promise<void> {
    await context.stores.auth.ensureResolved();
    if (context.stores.auth.isLoggedIn) {
      throw redirect({ href: RouteGuards.safePath(search.redirect), replace: true });
    }
  }

  /** 校验 `/login` 的查询参数：只认站内路径与已知的错误种类。 */
  static loginSearch(raw: Record<string, unknown>): LoginSearch {
    const error = RouteGuards.ERRORS.find((item) => item === raw.error);
    return {
      redirect: typeof raw.redirect === 'string' ? RouteGuards.safePath(raw.redirect) : undefined,
      error,
    };
  }

  /** 只允许站内路径，防止开放跳转。 */
  static safePath(path: string | undefined): string {
    return path?.startsWith('/') && !path.startsWith('//') ? path : '/sites';
  }
}
