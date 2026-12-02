import type React from 'react';
import { Card, CardTitle } from '@/components/Card';
import { Tag } from '@/components/Tag';
import { NumberFormat } from '@/core/format/number-format';
import { VerdictMeta } from '@/core/stats/verdict';
import type { QualityRow } from '@/repositories/stats/schema';

/**
 * 流量质量（设计稿 04 · Traffic quality）：一条分段条 + 四格明细（名称、浏览量 · 占比、一句解释）。
 * 四类固定都画（没有的给 0），顺序与颜色来自 `VerdictMeta`；段间 2px 间隙，两端 4px 圆角。
 */
export const QualityBreakdown: React.FC<{ rows: QualityRow[] }> = ({ rows }) => {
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
      <div className="flex items-center gap-2 text-[13px]">
        <Tag>Soon</Tag>
        Which signals flagged these visits, and from which networks.
      </div>
    </Card>
  );
};
