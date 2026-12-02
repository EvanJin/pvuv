import { useNavigate } from '@tanstack/react-router';
import { observer } from 'mobx-react';
import { useEffect } from 'react';
import { Card } from '@/components/Card';
import { useStores } from '@/stores';

/** 回调只处理一次：组件在导航中可能重挂，用模块外的标记而不是 ref（meme 用 ref 时线上出过无限跳转）。 */
class CallbackClaim {
  private static claimed = false;

  static claim(): boolean {
    if (CallbackClaim.claimed) return false;
    CallbackClaim.claimed = true;
    return true;
  }
}

/**
 * Google 回调（设计稿 02b「Signing you in…」）。读地址上的 code / state → 换会话 → 回到登录前要去的地方；
 * 取消、state 对不上、换码失败都回登录页并带上原因（`/login?error=…`，登录页显示 02c / 02d / 02e）。
 * 先清掉地址里的 code，避免刷新或分享时重复使用。
 */
const OAuthCallback = observer(() => {
  const { auth, ui } = useStores();
  const navigate = useNavigate();

  useEffect(() => {
    if (!CallbackClaim.claim()) return;
    const result = auth.google.consume(window.location.search);
    window.history.replaceState(null, '', '/oauth/callback');
    if (result.kind === 'cancelled') {
      void navigate({ to: '/login', replace: true });
      return;
    }
    if (result.kind === 'invalid') {
      void navigate({ to: '/login', search: { error: 'googleFailed' }, replace: true });
      return;
    }
    void auth.loginWithGoogle(result.code).then((error) => {
      if (error) {
        void navigate({ to: '/login', search: { error }, replace: true });
        return;
      }
      ui.toast(`Signed in as ${auth.user?.email ?? 'you'}`);
      void navigate({ href: result.redirect, replace: true });
    });
  }, []);

  return (
    <main className="bg-dot-grid flex min-h-screen items-center justify-center p-6">
      <Card data-screen-label="02b Signing in" className="flex w-full max-w-[420px] flex-col items-center gap-4 p-8 py-12 text-center">
        <div aria-hidden="true" className="size-7 animate-[hm-spin_0.8s_linear_infinite] rounded-full border-[3px] border-line border-t-brand" />
        <h1 className="m-0 font-display text-[22px] font-bold text-ink">Signing you in…</h1>
        <p className="m-0 text-sm text-muted">Checking your Google account. This takes a second or two.</p>
      </Card>
    </main>
  );
});

export default OAuthCallback;
