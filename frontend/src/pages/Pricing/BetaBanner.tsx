import { ButtonStyle } from '@/components/Button';
import { Tag } from '@/components/Tag';
import { SiteConfig } from '@/core/site/config';
import EntryLink from '@/layouts/PublicLayout/EntryLink';
import { PricingContent } from '@/pages/Pricing/content';

/**
 * 免费内测横幅（设计稿 07d 访客 / 07e 已登录，2026-12-04 产品负责人「确认，不限量，不写邮件通知」）：
 * 紫色淡底 brandBg · FREE BETA 胶囊 · 一行标题 · 一行正文 · 本屏唯一的主按钮。
 *
 * 显不显示由定价页按 `AuthStore.freeBeta` 决定（编排在父层），这里只管长相。按钮用 `EntryLink`：
 * 访客去登录（Start free）、已登录去站点列表（Go to your sites），「去哪」不在这里再判一次。
 * 刻意不写：内测的结束日期、「开始收费前发邮件」（没定、也没做，不承诺）。
 */
const BetaBanner = () => (
  <aside
    aria-label="Free beta"
    className="mb-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3.5 rounded-[18px] bg-brand-bg px-[22px] py-5"
  >
    <div className="flex min-w-0 flex-[1_1_520px] flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-2.5">
        <Tag tone="brand">Free beta</Tag>
        <h2 className="m-0 font-display text-xl font-bold text-ink">{SiteConfig.NAME} is free while it’s in beta</h2>
      </div>
      <p className="m-0 text-[15px] leading-relaxed text-body">{PricingContent.BETA_BODY}</p>
    </div>
    <EntryLink className={`${ButtonStyle.of('primary', 'l')} no-underline hover:text-on-brand`} signedIn="Go to your sites">
      Start free
    </EntryLink>
  </aside>
);

export default BetaBanner;
