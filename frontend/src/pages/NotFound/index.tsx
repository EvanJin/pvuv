import { Link } from '@tanstack/react-router';
import { Card } from '@/components/Card';
import { Logo } from '@/components/Logo';
import { SiteConfig } from '@/core/site/config';

/** 认不出的地址：一句话 + 回首页 / 控制台。设计稿没画这一屏，沿用登录页的版式。 */
const NotFound = () => (
  <div className="bg-dot-grid flex min-h-screen flex-col">
    <div className="px-6 py-5">
      <Link to="/" aria-label={`${SiteConfig.NAME} home`} className="no-underline">
        <Logo />
      </Link>
    </div>
    <main className="flex flex-auto items-center justify-center p-6">
      <Card className="flex w-full max-w-[420px] flex-col gap-3 p-8">
        <h1 className="m-0 font-display text-2xl font-bold text-ink">Page not found</h1>
        <p className="m-0 text-sm text-muted">The address may be mistyped, or the page has moved.</p>
        <div className="flex gap-4 text-sm">
          <Link to="/">Home</Link>
          <Link to="/sites">Your sites</Link>
        </div>
      </Card>
    </main>
  </div>
);

export default NotFound;
