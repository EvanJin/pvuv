import { Link, useSearch } from '@tanstack/react-router';
import { observer } from 'mobx-react';
import { useState } from 'react';
import { Card } from '@/components/Card';
import { Logo } from '@/components/Logo';
import { Notice } from '@/components/Notice';
import { SiteConfig } from '@/core/site/config';
import { useStores } from '@/stores';
import type { SignInError } from '@/stores/auth';
import { GoogleOAuth } from '@/stores/auth/google-oauth';

/** 各失败种类的说法（设计稿 02d–02e；02c「Not allowed」随允许名单一起去掉）：发生了什么 + 能做什么。 */
class SignInCopy {
  static readonly ERRORS: Record<SignInError, { title: string; body: string }> = {
    unverified: {
      title: 'This Google account’s email isn’t verified',
      body: 'Verify your email with Google first, or use a different account.',
    },
    googleFailed: {
      title: 'Google sign-in didn’t finish',
      body: 'The sign-in link expired or was already used. Nothing was changed. Try again.',
    },
    // Flow v2 改了说法：Uvmeter 是托管服务、不做自托管（2026-12-03），用户不是「运行这个实例的人」，不该叫他去配凭据
    unconfigured: {
      title: 'Sign-in isn’t working right now',
      body: `This is on our side, not your account. Try again in a few minutes, or email ${SiteConfig.SUPPORT_EMAIL} if it keeps happening.`,
    },
  };
}

/**
 * 登录（设计稿 02）：只有 Google（2026-12-02 产品负责人「我们自己接入 Google oauth」），第一次登录即建号。
 * 状态：02 默认 · 02a 正在跳去 Google（顶部进度条）· 02d–02e 回调页带回的失败（`?error=`），或本地没配 client_id 时直接 02e。
 * Flow v2（2026-12-03）：卡片底部链出 Terms / Privacy；02e 改成托管服务的说法（「我们这边的问题」）。
 */
const Login = observer(() => {
  const { auth } = useStores();
  const search = useSearch({ from: '/login' });
  const [redirecting, setRedirecting] = useState(false);
  const error: SignInError | undefined = auth.google.configured ? search.error : 'unconfigured';
  const copy = error ? SignInCopy.ERRORS[error] : null;

  const start = () => {
    setRedirecting(true);
    auth.google.start(search.redirect ?? GoogleOAuth.DEFAULT_REDIRECT);
  };

  return (
    <div data-screen-label="02 Sign in" className="bg-dot-grid relative flex min-h-screen flex-col">
      {redirecting ? (
        <div aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] overflow-hidden bg-brand-bg">
          <div className="h-[3px] w-2/5 animate-[uv-route_1.1s_ease-in-out_infinite] bg-brand" />
        </div>
      ) : null}
      <div className="px-6 py-5">
        <Link to="/" aria-label={`${SiteConfig.NAME} home`} className="no-underline">
          <Logo />
        </Link>
      </div>
      <main className="flex flex-auto items-center justify-center p-6">
        <Card className="flex w-full max-w-[420px] flex-col gap-5 p-8">
          <div className="flex flex-col gap-2">
            <h1 className="m-0 font-display text-2xl font-bold tracking-[-0.01em] text-ink">Sign in to {SiteConfig.NAME}</h1>
            <p className="m-0 text-sm leading-relaxed text-muted">Use your Google account. The first sign-in creates your account.</p>
          </div>
          {copy ? <Notice title={copy.title}>{copy.body}</Notice> : null}
          <button
            type="button"
            onClick={start}
            disabled={redirecting || !auth.google.configured}
            className="flex min-h-12 w-full cursor-pointer items-center justify-center gap-2.5 rounded-btn border border-ink bg-ink text-[15px] font-semibold text-on-ink hover:bg-body disabled:cursor-default disabled:opacity-60"
          >
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
              <circle cx="9" cy="9" r="8" fill="none" stroke="currentColor" strokeWidth="1.6" />
              <path d="M9 9h5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
            {redirecting ? 'Opening Google…' : 'Continue with Google'}
          </button>
          {/* 设计稿 02（Flow v2）：登录即接受条款与隐私政策，所以在按钮下面链出两份文件 */}
          <p className="m-0 text-xs leading-normal text-muted">
            We only read your name, email and profile picture. By continuing you agree to the <Link to="/terms">Terms</Link> and{' '}
            <Link to="/privacy">Privacy Policy</Link>.
          </p>
        </Card>
      </main>
      <div className="px-6 py-5 text-center text-[13px]">
        <Link to="/" className="text-muted">
          ← Back to home
        </Link>
      </div>
    </div>
  );
});

export default Login;
