import { Link } from '@tanstack/react-router';
import { ButtonStyle } from '@/components/Button';
import { Logo } from '@/components/Logo';
import { ThemeToggle } from '@/components/ThemeToggle';
import { SiteConfig } from '@/core/site/config';
import { Cx } from '@/core/ui/cx';
import EntryLink from '@/layouts/PublicLayout/EntryLink';
import type { PublicArea } from '@/layouts/PublicLayout/public-area';

/** 页头导航的三项（设计稿 W1：Product · Docs · Pricing；法律页只从页脚链出，多数网站都这样）。 */
class HeaderNav {
  static readonly LINKS: ReadonlyArray<{ area: PublicArea; to: '/' | '/docs/install-analytics-script' | '/pricing'; label: string }> = [
    { area: 'home', to: '/', label: 'Product' },
    { area: 'docs', to: '/docs/install-analytics-script', label: 'Docs' },
    { area: 'pricing', to: '/pricing', label: 'Pricing' },
  ];
}

/**
 * 公开站页头（设计稿 W1，Flow v2 2026-12-03）：Logo · Product / Docs / Pricing · Sign in · 主按钮「Get started →」。吸顶，半透明底。
 *
 * v1 的页头只在首页、导航是首页的节内锚点；v2 有首页、指南、定价、法律四块，页头成了共用部件，当前这块的链接用 brand-text 加下划线
 * 并标 `aria-current`。已登录时「Sign in」换成「Open console」，两个按钮都直接去站点列表（见 `EntryLink`）。
 * 2026-12-04：Sign in 前加主题切换（W2 ThemeToggle）。预渲染 HTML 里它总是 System 图标（服务端不知道访客选了什么），接管后才换。
 *
 * 高度 73px（上下 14px 内边距 + 44px 按钮 + 1px 底边）：`PublicLayout` 的锚点 scroll-margin 依赖它，改高度要同步那里。
 */
const SiteHeader = ({ current }: { current: PublicArea }) => (
  <header className="sticky top-0 z-10 border-b border-line bg-ground/90 backdrop-blur-md">
    <nav aria-label="Main" className="mx-auto flex max-w-[1200px] flex-wrap items-center gap-6 px-6 py-3.5">
      <Link to="/" aria-label={`${SiteConfig.NAME} home`} className="no-underline">
        <Logo />
      </Link>
      <div className="flex flex-auto flex-wrap gap-[22px] text-sm">
        {HeaderNav.LINKS.map((link) => {
          const on = link.area === current;
          return (
            <Link
              key={link.area}
              to={link.to}
              aria-current={on ? 'page' : undefined}
              className={Cx.join(
                'decoration-2 underline-offset-[6px]',
                on ? 'text-brand-text underline' : 'text-body no-underline hover:text-ink',
              )}
            >
              {link.label}
            </Link>
          );
        })}
      </div>
      <ThemeToggle />
      <EntryLink className="text-sm font-medium text-ink no-underline hover:text-ink" signedIn="Open console">
        Sign in
      </EntryLink>
      <EntryLink className={`${ButtonStyle.of('primary', 'm')} no-underline hover:text-on-brand`}>Get started →</EntryLink>
    </nav>
  </header>
);

export default SiteHeader;
