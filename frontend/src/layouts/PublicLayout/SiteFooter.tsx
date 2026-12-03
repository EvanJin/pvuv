import { SiteConfig } from '@/core/site/config';
import EntryLink from '@/pages/Home/sections/EntryLink';

/**
 * 公开站页脚。Privacy / Terms 还没有页面，先不放链接（不链到空页）。
 * 「Sign in」已登录时与页头一样换成「Open console」：设计稿页脚这里文字写死、只换了去向，已登录还写 Sign in 说不通，所以不照抄。
 */
const SiteFooter = () => (
  <footer className="border-t border-line bg-surface">
    <div className="mx-auto flex max-w-[1200px] flex-wrap justify-between gap-4 px-6 py-6 text-[13px] text-muted">
      <span>
        © {new Date().getFullYear()} {SiteConfig.NAME}
      </span>
      <div className="flex flex-wrap gap-4">
        <a href="#faq" className="text-muted">
          FAQ
        </a>
        <EntryLink className="text-muted" signedIn="Open console">
          Sign in
        </EntryLink>
      </div>
    </div>
  </footer>
);

export default SiteFooter;
