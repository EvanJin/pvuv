import { Link } from '@tanstack/react-router';
import { ButtonStyle } from '@/components/Button';
import { Kicker } from '@/components/Card';
import { PlanCatalog } from '@/core/billing/plan-catalog';

/**
 * 首页价格栏（设计稿 01 Home，Flow v2 新加，在 FAQ 之前）：免费额度、「from $9」、机器人不计费，链去定价页。
 * 计费问答只放定价页自己的 FAQ，不进首页的 FAQPage（同一组问答全站只标一处）。数字取 `PlanCatalog`。
 */
const PricingStrip = () => {
  const free = PlanCatalog.free();
  const starter = PlanCatalog.cheapestPaid();
  return (
    <section id="pricing" className="mx-auto max-w-[1200px] px-6 pt-16">
      <div className="flex flex-wrap items-center justify-between gap-7 rounded-modal border border-line bg-surface p-8">
        <div className="flex min-w-0 flex-[1_1_420px] flex-col gap-2.5">
          <Kicker>Pricing</Kicker>
          <h2 className="m-0 font-display text-[30px] font-bold tracking-[-0.02em] text-ink">You pay for humans. Bots are on us.</h2>
          <p className="m-0 text-[15px] leading-relaxed">
            Plans count only clean pageviews. Suspect visits, bots and crawlers are shown on your dashboard but never billed.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-7">
          <div className="flex flex-col gap-0.5">
            <span className="font-display text-[26px] font-bold text-ink">Free</span>
            <span className="text-[13px] text-muted">{PlanCatalog.pageviewsText(free)} human pageviews / month</span>
          </div>
          <div className="flex flex-col gap-0.5">
            <span className="font-display text-[26px] font-bold text-ink">from ${starter.monthUsd}</span>
            <span className="text-[13px] text-muted">a month, or ${starter.yearUsd} a year</span>
          </div>
          <Link to="/pricing" className={`${ButtonStyle.of('ghost', 'l')} no-underline hover:text-ink`}>
            Compare plans →
          </Link>
        </div>
      </div>
    </section>
  );
};

export default PricingStrip;
