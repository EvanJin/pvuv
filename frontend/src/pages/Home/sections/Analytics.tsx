import { Kicker } from '@/components/Card';

/**
 * 统计能力清单（次词放在这一节的标题里，不进 H1）。Flow v2：不做自托管，次词去掉 self-hosted，
 * 最后一条从「数据在你自己的 Cloudflare 账号和数据库」改为 24 个月保留期（2026-12-03「2 可以」）。
 */
class AnalyticsPoints {
  static readonly POINTS: readonly string[] = [
    'Visitors, pageviews, sessions per site and page',
    'Sources, full UTM and ad click IDs',
    'Real time on page from the tab’s visibility',
    'Several domains and subdomains per site',
    'IPs hashed at the edge — never stored in plain text',
    'Raw visits kept 24 months, then deleted',
  ];
}

const Analytics = () => (
  <section id="analytics" className="border-y border-line bg-surface">
    <div className="mx-auto flex max-w-[1200px] flex-wrap items-start gap-10 px-6 py-16">
      <div className="flex min-w-0 flex-[1_1_380px] flex-col gap-3">
        <Kicker>Analytics</Kicker>
        <h2 className="m-0 font-display text-[34px] font-bold tracking-[-0.02em] text-ink">
          Web analytics with bot detection built in
        </h2>
        <p className="m-0 text-base leading-relaxed">
          The numbers you already rely on, counted for humans only — and the excluded traffic is kept beside them, not thrown away.
        </p>
      </div>
      <ul className="m-0 grid min-w-0 flex-[1_1_420px] list-none grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-3.5 p-0 text-sm">
        {AnalyticsPoints.POINTS.map((point) => (
          <li key={point} className="rounded-btn border border-raised p-4">
            {point}
          </li>
        ))}
      </ul>
    </div>
  </section>
);

export default Analytics;
