import { observer } from 'mobx-react';
import { useState } from 'react';
import { Kicker } from '@/components/Card';
import { FaqList } from '@/components/FaqList';
import { Segmented } from '@/components/Segmented';
import { Tag } from '@/components/Tag';
import { type BillingPeriod, PlanCatalog } from '@/core/billing/plan-catalog';
import { SiteConfig } from '@/core/site/config';
import PublicLayout from '@/layouts/PublicLayout';
import BetaBanner from '@/pages/Pricing/BetaBanner';
import { PricingContent } from '@/pages/Pricing/content';
import PlanCard from '@/pages/Pricing/PlanCard';
import { useStores } from '@/stores';

/** 计费周期切换的两项。 */
class PeriodOptions {
  static readonly OPTIONS: Array<{ value: BillingPeriod; label: string }> = [
    { value: 'month', label: 'Monthly' },
    { value: 'year', label: 'Yearly · 2 months free' },
  ];
}

/**
 * 定价页 `/pricing`（设计稿 07，Flow v2 2026-12-03：「给出一个合理本站订阅使用的计划」→「档位价格可以」→ 不做自托管）。
 * 首屏（唯一的 H1 + 直接回答的第一段 + 月 / 年切换）· 四张套餐卡 · 更大量走邮件 · 「Every plan includes」与「How usage is counted」·
 * 计费问答。数字全取 `PlanCatalog`，SEO 在 `PricingSeo`。
 *
 * 刻意没有的（设计稿文件头）：自托管、「最受欢迎」角标（没有数据撑）、竞品名、哪一档带广告防护（SOON，不承诺）、按席位收费。
 * 预渲染的是月付；切到年付是浏览器里的本地状态。
 *
 * 免费内测（2026-12-04，设计稿 07d / 07e）：开关只在后端（`UVMETER_BILLING__FREE_BETA`），经 `/auth/me` 到 `AuthStore.freeBeta`。
 * 打开时这一页编排三处：套餐区上方的横幅、套餐卡去掉按钮、问答最前加一条。H1、首段、meta 与结构化数据不动（SEO 已定，
 * 这页仍是讲价格的）。内测状态要等浏览器确认身份后才知道，预渲染 / 实时 SSR 的 HTML 一律是非内测版 —— 公开产物零差异，
 * 代价是内测时横幅在加载后才出现。
 */
const Pricing = observer(() => {
  const [period, setPeriod] = useState<BillingPeriod>('month');
  const beta = useStores().auth.freeBeta;
  const free = PlanCatalog.free();
  const top = PlanCatalog.top();

  return (
    <PublicLayout current="pricing">
      <main className="flex-auto">
        <section className="mx-auto flex max-w-[1200px] flex-col items-center gap-[18px] px-6 pt-16 pb-8 text-center">
          <Kicker>Pricing</Kicker>
          <h1 className="m-0 font-display text-5xl leading-[1.05] font-bold tracking-[-0.03em] text-ink max-md:text-[38px]">{SiteConfig.NAME} pricing</h1>
          <p className="m-0 max-w-[640px] text-[17px] leading-[1.65]">
            Start free with {PlanCatalog.pageviewsText(free)} human pageviews a month. Paid plans start at ${PlanCatalog.cheapestPaid().monthUsd} a
            month and count only clean pageviews — bots, suspect visits and crawlers are never billed.
          </p>
          <div className="mt-1.5">
            <Segmented label="Billing period" options={PeriodOptions.OPTIONS} value={period} onPick={setPeriod} />
          </div>
        </section>

        <section aria-label="Plans" className="mx-auto max-w-[1200px] px-6 pt-2 pb-6">
          {beta ? <BetaBanner /> : null}
          <div className="grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] items-stretch gap-4">
            {PlanCatalog.PLANS.map((plan) => (
              <PlanCard key={plan.id} plan={plan} period={period} beta={beta} />
            ))}
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-[18px] border border-line bg-surface px-[22px] py-[18px]">
            <span className="text-[15px]">
              <strong className="text-ink">More than {PlanCatalog.pageviewsText(top)} human pageviews a month?</strong> We’ll set up a plan
              that fits.
            </span>
            <a href={`mailto:${SiteConfig.SUPPORT_EMAIL}?subject=Larger%20plan`} className="text-sm font-semibold">
              {SiteConfig.SUPPORT_EMAIL}
            </a>
          </div>
          <p className="mt-3.5 mb-0 text-center text-[13px] text-muted">
            Prices in US dollars. Waffo Pancake handles checkout and sales tax as the merchant of record.
          </p>
        </section>

        <section className="mx-auto flex max-w-[1200px] flex-wrap gap-5 px-6 py-10">
          <div className="flex min-w-0 flex-[1_1_340px] flex-col gap-3 rounded-[18px] border border-line bg-surface p-6">
            <h2 className="m-0 font-display text-[22px] font-bold text-ink">Every plan includes</h2>
            <ul className="m-0 flex list-none flex-col gap-2 p-0 text-sm leading-normal">
              {PricingContent.INCLUDES.map((item) => (
                <li key={item.text} className="flex flex-wrap items-center gap-2">
                  {item.text}
                  {item.soon ? <Tag>Soon</Tag> : null}
                </li>
              ))}
            </ul>
          </div>
          <div className="flex min-w-0 flex-[1_1_340px] flex-col gap-3 rounded-[18px] border border-line bg-surface p-6">
            <h2 className="m-0 font-display text-[22px] font-bold text-ink">How usage is counted</h2>
            <ul className="m-0 flex list-none flex-col gap-2 p-0 text-sm leading-normal">
              {PricingContent.COUNTING.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
        </section>

        <section id="faq" className="mx-auto flex max-w-[860px] flex-col gap-5 px-6 pt-6 pb-[72px]">
          <h2 className="m-0 font-display text-[30px] font-bold tracking-[-0.02em] text-ink">Billing questions</h2>
          <FaqList items={beta ? [PricingContent.BETA_FAQ, ...PricingContent.FAQ] : PricingContent.FAQ} />
        </section>
      </main>
    </PublicLayout>
  );
});

export default Pricing;
