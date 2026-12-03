import { ButtonStyle } from '@/components/Button';
import { Logo } from '@/components/Logo';
import EntryLink from '@/pages/Home/sections/EntryLink';

/**
 * 公开站页头：Logo · 节内导航 · Sign in · 主按钮「Get started →」。吸顶，半透明底。
 * 已登录时「Sign in」换成「Open console」，两个按钮都直接去站点列表（设计稿 01 Home，见 `EntryLink`）。
 */
const SiteHeader = () => (
  <header className="sticky top-0 z-10 border-b border-line bg-ground/90 backdrop-blur-md">
    <nav aria-label="Main" className="mx-auto flex max-w-[1200px] flex-wrap items-center gap-6 px-6 py-3.5">
      <a href="#top" className="no-underline">
        <Logo />
      </a>
      <div className="flex flex-auto flex-wrap gap-5 text-sm">
        <a href="#how" className="text-body no-underline hover:text-ink">
          How it works
        </a>
        <a href="#detection" className="text-body no-underline hover:text-ink">
          Detection
        </a>
        <a href="#analytics" className="text-body no-underline hover:text-ink">
          Analytics
        </a>
        <a href="#faq" className="text-body no-underline hover:text-ink">
          FAQ
        </a>
      </div>
      <EntryLink className="text-sm font-medium text-ink no-underline" signedIn="Open console">
        Sign in
      </EntryLink>
      <EntryLink className={`${ButtonStyle.of('primary', 'm')} no-underline hover:text-on-brand`}>Get started →</EntryLink>
    </nav>
  </header>
);

export default SiteHeader;
