import { ButtonStyle } from '@/components/Button';
import { type BillingPeriod, type Plan, PlanCatalog } from '@/core/billing/plan-catalog';
import EntryLink from '@/layouts/PublicLayout/EntryLink';

/**
 * 一档套餐的卡（设计稿 KitV2 05 · Plan card / 07 Pricing）：名字 · 价签 · 三条 ✓ · 按钮。付费档的按钮是主按钮，免费档是幽灵按钮。
 *
 * 按钮**暂时**偏离设计稿：稿里付费档要直接进 Waffo 结账（访客先登录再接着去结账；已登录的按当前套餐写 Upgrade / Move to、
 * 当前那档标 CURRENT PLAN），这些要 Phase 3 的套餐与结账接口。在那之前所有按钮都走 `EntryLink`：访客去登录、已登录去站点列表，
 * 文字用访客版。Phase 3 接上结账时这里换成按当前套餐算按钮。
 *
 * 免费内测（`beta`，设计稿 07d / 07e）：价签照常（让人知道内测之后的价），按钮换成虚线框的一句说明——内测里什么都不卖
 * （后端结账回 40331），主操作只有横幅上那一个。
 */
const PlanCard = ({ plan, period, beta }: { plan: Plan; period: BillingPeriod; beta: boolean }) => {
  const tag = PlanCatalog.priceTag(plan, period);
  const free = plan.monthUsd === 0;
  return (
    <div className="flex flex-col gap-3.5 rounded-[18px] border border-line bg-surface p-[22px]">
      <h2 className="m-0 min-h-6 font-display text-xl font-bold text-ink">{plan.name}</h2>
      <div className="flex flex-col gap-0.5">
        <div className="flex items-baseline gap-1.5">
          <span className="font-display text-4xl font-bold tracking-[-0.02em] text-ink">{tag.price}</span>
          <span className="text-sm text-muted">{tag.per}</span>
        </div>
        <span className="min-h-[18px] text-[13px] text-muted">{tag.note}</span>
      </div>
      <ul className="m-0 flex flex-auto list-none flex-col gap-2 p-0 text-sm">
        <li className="flex gap-2">
          <span aria-hidden="true" className="text-brand-text">
            ✓
          </span>
          <span>
            <strong className="text-ink">{PlanCatalog.pageviewsText(plan)}</strong> human pageviews a month
          </span>
        </li>
        <li className="flex gap-2">
          <span aria-hidden="true" className="text-brand-text">
            ✓
          </span>
          <span>Up to {plan.sites} sites</span>
        </li>
        <li className="flex gap-2">
          <span aria-hidden="true" className="text-brand-text">
            ✓
          </span>
          <span>Bots and crawlers never billed</span>
        </li>
      </ul>
      {beta ? (
        <span className="rounded-btn border border-dashed border-field py-3 text-center text-sm font-semibold text-muted">
          {free ? 'Stays free after the beta' : 'Available after the beta'}
        </span>
      ) : (
        <EntryLink className={`${ButtonStyle.of(free ? 'ghost' : 'primary', 'l')} w-full no-underline ${free ? 'hover:text-ink' : 'hover:text-on-brand'}`}>
          {free ? 'Start free' : `Choose ${plan.name}`}
        </EntryLink>
      )}
    </div>
  );
};

export default PlanCard;
