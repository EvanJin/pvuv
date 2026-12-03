import { Link } from '@tanstack/react-router';
import type React from 'react';
import { Kicker } from '@/components/Card';
import { SiteConfig } from '@/core/site/config';
import EntryLink from '@/layouts/PublicLayout/EntryLink';

/** 页脚的一栏：等宽小标题 + 一列链接。 */
const FooterColumn: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <div className="flex flex-col gap-2.5">
    <Kicker tone="muted">{title}</Kicker>
    {children}
  </div>
);

/** 页脚链接的样式：正文色、悬停变亮，不加下划线（设计稿 W1）。 */
class FooterLink {
  static readonly CLASS = 'text-body no-underline hover:text-ink';
}

/**
 * 公开站页脚（设计稿 W1，Flow v2 2026-12-03）：品牌一句话 + 四栏 —— Product（Home · Pricing · Sign in）· Docs（Install guide）·
 * Legal（Terms · Privacy）· Contact（support@uvmeter.ai，2026-12-03 产品负责人定的地址与主体名）。
 *
 * 条款与隐私就是从这里链出的（v1 页脚只写了不链到任何地方的 Privacy / Terms 字样）。每个公开页都带这个页脚，
 * 所以构建检查的「孤儿页」不会报：任何公开页都至少从这里被链到。
 * 「Sign in」已登录时换成「Open console」：已登录还写 Sign in 说不通（设计稿写死了文字、只换了去向，这里不照抄）。
 */
const SiteFooter = () => (
  <footer className="border-t border-line bg-surface">
    <div className="mx-auto flex max-w-[1200px] flex-col gap-7 px-6 pt-10 pb-7">
      <div className="flex flex-wrap justify-between gap-10">
        <div className="flex min-w-0 flex-[1_1_260px] flex-col gap-2">
          <span className="font-display text-lg font-bold text-ink">{SiteConfig.NAME}</span>
          <span className="max-w-[300px] text-[13px] leading-relaxed text-muted">
            Web analytics that counts humans and keeps invalid traffic away from your ads.
          </span>
        </div>
        <div className="grid grid-cols-[repeat(4,minmax(120px,1fr))] gap-6 text-[13px] max-md:grid-cols-2">
          <FooterColumn title="Product">
            <Link to="/" className={FooterLink.CLASS}>
              Home
            </Link>
            <Link to="/pricing" className={FooterLink.CLASS}>
              Pricing
            </Link>
            <EntryLink className={FooterLink.CLASS} signedIn="Open console">
              Sign in
            </EntryLink>
          </FooterColumn>
          <FooterColumn title="Docs">
            <Link to="/docs/install-analytics-script" className={FooterLink.CLASS}>
              Install guide
            </Link>
          </FooterColumn>
          <FooterColumn title="Legal">
            <Link to="/terms" className={FooterLink.CLASS}>
              Terms of Service
            </Link>
            <Link to="/privacy" className={FooterLink.CLASS}>
              Privacy Policy
            </Link>
          </FooterColumn>
          <FooterColumn title="Contact">
            <a href={`mailto:${SiteConfig.SUPPORT_EMAIL}`}>{SiteConfig.SUPPORT_EMAIL}</a>
          </FooterColumn>
        </div>
      </div>
      <div className="border-t border-line pt-[18px] text-xs text-muted">
        © {new Date().getFullYear()} {SiteConfig.NAME}
      </div>
    </div>
  </footer>
);

export default SiteFooter;
