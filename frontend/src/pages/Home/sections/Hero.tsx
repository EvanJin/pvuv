import { ButtonStyle } from '@/components/Button';
import { Kicker } from '@/components/Card';
import { Tag } from '@/components/Tag';
import { PlanCatalog } from '@/core/billing/plan-catalog';
import { LlmsMarkup } from '@/core/prerender/domain';
import { SiteConfig } from '@/core/site/config';
import { VerdictMeta } from '@/core/stats/verdict';
import EntryLink from '@/layouts/PublicLayout/EntryLink';

/** 首屏示意卡的数（明确标 SAMPLE DATA，不冒充真实客户数据）。 */
class HeroSample {
  static readonly SHARES: Record<string, number> = { clean: 90.4, suspect: 4.1, bot: 3.6, crawler: 1.9 };
  static readonly SIGNALS: ReadonlyArray<[string, string]> = [
    ['Datacenter network (AS16509)', '612'],
    ['Browser automation flag', '301'],
    ['Missing browser fetch headers', '185'],
  ];
}

/**
 * 首屏：唯一的 H1（主词）+ 第一段直接回答「怎么防」+ 主按钮；右边是一张示意卡（标 SAMPLE DATA），硬阴影是主色（brand 填充色）。
 */
const Hero = () => (
  <section className="mx-auto flex max-w-[1200px] flex-wrap items-center gap-12 px-6 pt-[72px] pb-14">
    <div className="flex min-w-0 flex-[1_1_480px] flex-col gap-5">
      <Kicker>AdSense invalid traffic protection</Kicker>
      <h1 className="m-0 font-display text-[52px] leading-[1.05] font-bold tracking-[-0.03em] text-ink max-sm:text-[38px]">
        Protect your AdSense account from invalid traffic
      </h1>
      <p className="m-0 max-w-[560px] text-[17px] leading-relaxed">
        {/* 句号后的空格要显式写：JSX 会吞掉文字与 {…} 之间的换行，之前渲染成了「them.Uvmeter」 */}
        To protect an AdSense account from invalid traffic, you need to see which visits are bots and keep your ads away from them.{' '}
        {SiteConfig.NAME} scores every pageview from 0 to 100, shows where bad traffic comes from, and can load your ad code only for visitors
        it trusts.
      </p>
      <div className="flex flex-wrap gap-3">
        <EntryLink className={`${ButtonStyle.of('primary', 'l')} no-underline hover:text-on-brand`}>Start measuring for free →</EntryLink>
        <a href="#how" className={`${ButtonStyle.of('ghost', 'l')} no-underline hover:text-ink`}>
          See how it works
        </a>
      </div>
      {/* v2：不做自托管（2026-12-03），v1 这句「数据在你自己的 Cloudflare 账号和数据库」作废，改报免费额度 */}
      <p className="m-0 text-[13px] text-muted">
        One script tag. Free up to {PlanCatalog.pageviewsText(PlanCatalog.free())} human pageviews a month — no card.
      </p>
    </div>

    {/* 示意卡整块不进 Markdown 版（LlmsMarkup）：假数字读成文字，AI 引擎会当成真实数据引用 */}
    <figure {...LlmsMarkup.SKIP} className="m-0 min-w-0 flex-[1_1_420px]">
      <div className="flex flex-col gap-[18px] rounded-card border border-line bg-surface p-6 shadow-[6px_6px_0_var(--color-brand)]">
        <div className="flex items-center justify-between gap-3">
          <span className="font-mono text-[11px] tracking-[0.1em] text-muted">EXAMPLE.COM · LAST 7 DAYS</span>
          <Tag>Sample data</Tag>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div className="flex flex-col gap-1">
            <span className="text-[13px] text-muted">Human pageviews</span>
            <span className="font-display text-[34px] font-bold tracking-[-0.02em] text-ink">11,282</span>
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-[13px] text-muted">Kept away from your ads</span>
            <span className="font-display text-[34px] font-bold tracking-[-0.02em] text-ink">1,198</span>
          </div>
        </div>
        <div className="flex flex-col gap-2.5">
          <div role="img" aria-label="Traffic quality: clean 90.4%, suspect 4.1%, bot 3.6%, crawler 1.9%" className="flex h-3.5 gap-0.5">
            {VerdictMeta.ORDER.map((look, i) => (
              <div
                key={look.verdict}
                className={`${look.swatch} ${i === 0 ? 'rounded-l' : ''} ${i === VerdictMeta.ORDER.length - 1 ? 'rounded-r' : ''}`}
                style={{ flex: `${HeroSample.SHARES[look.verdict]} 1 0` }}
              />
            ))}
          </div>
          <div className="flex flex-wrap gap-3.5 text-xs">
            {VerdictMeta.ORDER.map((look) => (
              <span key={look.verdict} className="inline-flex items-center gap-1.5">
                <span className={`size-2.5 rounded-[3px] ${look.swatch}`} />
                {look.name} {HeroSample.SHARES[look.verdict]}%
              </span>
            ))}
          </div>
        </div>
        <div className="flex flex-col gap-2 border-t border-line2 pt-3.5 text-[13px]">
          <span className="font-mono text-[10px] tracking-[0.1em] text-muted">TOP SIGNALS THIS WEEK</span>
          {HeroSample.SIGNALS.map(([label, count]) => (
            <div key={label} className="flex justify-between">
              <span>{label}</span>
              <span className="font-mono text-ink">{count}</span>
            </div>
          ))}
        </div>
      </div>
      <figcaption className="mt-3.5 text-xs text-muted">Illustrative numbers. Your dashboard shows your own traffic.</figcaption>
    </figure>
  </section>
);

export default Hero;
