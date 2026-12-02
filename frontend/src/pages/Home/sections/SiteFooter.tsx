import { Link } from '@tanstack/react-router';
import { SiteConfig } from '@/core/site/config';

/** 公开站页脚。Privacy / Terms 还没有页面，先不放链接（不链到空页）。 */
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
        <Link to="/login" className="text-muted">
          Sign in
        </Link>
      </div>
    </div>
  </footer>
);

export default SiteFooter;
