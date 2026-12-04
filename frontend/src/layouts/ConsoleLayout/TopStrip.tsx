import { Link, useLocation, useNavigate, useParams } from '@tanstack/react-router';
import { observer } from 'mobx-react';
import { Fragment } from 'react';
import { ThemeToggle } from '@/components/ThemeToggle';
import { useStores } from '@/stores';

/**
 * 顶条（设计稿 W0 Top strip）：左边是位置（All sites › 站点 › 页面），右边是主题切换（W2，2026-12-04）与账号（头像 · 邮箱 · Sign out）。
 * museify 的顶条右边是余额与账号；本产品不收费，只留账号。
 */
const TopStrip = observer(() => {
  const { auth, sites, ui } = useStores();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const params = useParams({ strict: false }) as { siteId?: string };
  const site = params.siteId ? sites.find(params.siteId) : undefined;

  const crumbs: Array<{ label: string; to?: string }> = [{ label: 'All sites', to: '/sites' }];
  if (params.siteId) {
    crumbs.push({ label: site?.name ?? params.siteId, to: `/sites/${params.siteId}` });
    crumbs.push({ label: pathname.endsWith('/settings') ? 'Settings & code' : 'Dashboard' });
  }

  const signOut = async () => {
    await auth.logout();
    await navigate({ to: '/' });
    ui.toast('Signed out');
  };

  return (
    <header className="flex h-[60px] flex-none items-center gap-4 border-b border-line px-7">
      <nav aria-label="Breadcrumb" className="flex min-w-0 flex-auto items-center gap-2 overflow-hidden text-[13px] whitespace-nowrap">
        {crumbs.map((crumb, i) => {
          const last = i === crumbs.length - 1;
          return (
            <Fragment key={crumb.label}>
              {i > 0 ? (
                <span aria-hidden="true" className="text-field">
                  ›
                </span>
              ) : null}
              {last || !crumb.to ? (
                <span aria-current="page" className="font-semibold text-ink">
                  {crumb.label}
                </span>
              ) : (
                <Link to={crumb.to} className="font-medium text-muted no-underline hover:text-ink">
                  {crumb.label}
                </Link>
              )}
            </Fragment>
          );
        })}
      </nav>
      <div className="flex flex-none items-center gap-3">
        <ThemeToggle />
        {auth.user?.avatar_url ? (
          <img src={auth.user.avatar_url} alt="" referrerPolicy="no-referrer" className="size-8 rounded-full" />
        ) : (
          <span aria-hidden="true" className="grid size-8 place-items-center rounded-full bg-brand-bg text-xs font-bold text-brand-soft">
            {auth.initials}
          </span>
        )}
        <span className="text-[13px] text-body">{auth.user?.email}</span>
        <button type="button" onClick={signOut} className="cursor-pointer px-1 py-1.5 text-[13px] text-muted hover:text-ink">
          Sign out
        </button>
      </div>
    </header>
  );
});

export default TopStrip;
