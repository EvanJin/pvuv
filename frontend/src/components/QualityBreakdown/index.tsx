import type React from 'react';
import { BreakdownList } from '@/components/BreakdownList';
import { Card, CardTitle } from '@/components/Card';
import { ExclusionRows } from '@/components/QualityBreakdown/exclusion-rows';
import { NumberFormat } from '@/core/format/number-format';
import { VerdictMeta } from '@/core/stats/verdict';
import type { ExclusionBreakdown, QualityRow } from '@/repositories/stats/schema';

/**
 * 流量质量（设计稿 04 · Traffic quality）：一条分段条 + 四格明细（名称、浏览量 · 占比、一句解释）。
 * 四类固定都画（没有的给 0），顺序与颜色来自 `VerdictMeta`；段间 2px 间隙，两端 4px 圆角。
 *
 * 下方三栏（2026-12-03 起替代原来的 SOON 行，owner：「bot 和 crawler 的名称是否可以在展示出来」→「确认」）：
 * 爬虫按名字 · 被判原因（信号）· 来源网络。bot 不给名字 —— 它们伪装成浏览器，能如实给的只有「靠什么抓到」和「从哪来」。
 */
export const QualityBreakdown: React.FC<{ rows: QualityRow[]; breakdown: ExclusionBreakdown }> = ({ rows, breakdown }) => {
  const bot = VerdictMeta.look('bot');
  const suspect = VerdictMeta.look('suspect');
  const flaggedLegend = [bot, suspect].map((look) => ({ name: look.name, swatch: look.swatch }));
  const count = (verdict: string) => rows.find((row) => row.verdict === verdict)?.pageviews ?? 0;
  const total = rows.reduce((sum, row) => sum + row.pageviews, 0);
  const items = VerdictMeta.ORDER.map((look) => ({ ...look, views: count(look.verdict) }));
  const visible = items.filter((item) => item.views > 0);
  const label = items.map((item) => `${item.name} ${NumberFormat.percent(item.views, total)}`).join(', ');

  return (
    <Card as="section" aria-labelledby="uv-quality" className="flex flex-col gap-3.5 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <CardTitle id="uv-quality">Traffic quality</CardTitle>
        <span className="text-xs text-muted">All pageviews in the period, by verdict</span>
      </div>
      <div role="img" aria-label={label} className="flex h-4 gap-0.5">
        {visible.map((item, i) => (
          <div
            key={item.verdict}
            className={`${item.swatch} ${i === 0 ? 'rounded-l' : ''} ${i === visible.length - 1 ? 'rounded-r' : ''}`}
            style={{ flex: `${item.views} 1 0` }}
          />
        ))}
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-3">
        {items.map((item) => (
          <div key={item.verdict} className="flex flex-col gap-1 rounded-btn border border-line2 px-3.5 py-3">
            <span className="inline-flex items-center gap-2 text-[13px] font-semibold text-ink">
              <span className={`size-2.5 rounded-[3px] ${item.swatch}`} />
              {item.name}
            </span>
            <span className="font-mono text-[13px] text-ink">
              {NumberFormat.int(item.views)} · {NumberFormat.percent(item.views, total)}
            </span>
            <span className="text-xs leading-normal text-muted">{item.help}</span>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(280px,1fr))] gap-6 border-t border-line2 pt-4">
        <BreakdownList
          title="Crawlers by name"
          legend={[{ name: 'Crawler', swatch: VerdictMeta.look('crawler').swatch }]}
          headLabel="CRAWLER · RUN BY"
          rows={ExclusionRows.crawlers(breakdown.crawlers)}
          emptyText="No crawlers in this period."
          footnote="Named from the user agent they announce. Not counted in any number above."
        />
        <BreakdownList
          title="Why flagged"
          legend={flaggedLegend}
          headLabel="SIGNAL"
          rows={ExclusionRows.signals(breakdown.signals)}
          emptyText="Nothing flagged in this period."
          footnote="One visit can fire several signals, so the rows add up to more than the bot + suspect total. ALWAYS BOT: that signal alone is enough."
        />
        <BreakdownList
          title="Networks"
          legend={flaggedLegend}
          headLabel="NETWORK · AS NUMBER"
          rows={ExclusionRows.networks(breakdown.networks)}
          emptyText="No bot or suspect visits in this period."
          footnote="Who runs the network the visit came from, as Cloudflare sees it. Bot and suspect visits only."
        />
      </div>
    </Card>
  );
};
