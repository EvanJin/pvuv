import type React from 'react';
import { useState } from 'react';
import { Card, CardTitle } from '@/components/Card';
import { DateFormat, NumberFormat } from '@/core/format/number-format';
import type { DailyPoint } from '@/repositories/stats/schema';

/** 画图前算好的一根柱子。 */
interface Bar {
  point: DailyPoint;
  cleanPct: number;
  excludedPct: number;
  tick: string;
}

/** 柱子与坐标的计算（与渲染分开，便于看清楚口径）。 */
class TrendScale {
  /** 纵轴顶取「好读的整数」：1 / 2 / 2.5 / 5 × 10ⁿ 里第一个不小于最大值的。小站点每天几次浏览也能看清柱子。 */
  private static readonly NICE = [1, 2, 2.5, 5, 10];

  static top(points: DailyPoint[]): number {
    const max = Math.max(0, ...points.map((p) => p.pageviews + p.excluded_pageviews));
    if (max <= 0) return 10;
    const magnitude = 10 ** Math.floor(Math.log10(max));
    const nice = TrendScale.NICE.find((step) => step * magnitude >= max) ?? 10;
    return nice * magnitude;
  }

  /** 7 天每天一个刻度，30 天每 5 天，更长每 15 天（从最右一天往回数，最新的一天总有标签）。 */
  static bars(points: DailyPoint[], top: number): Bar[] {
    const every = points.length <= 7 ? 1 : points.length <= 30 ? 5 : 15;
    return points.map((point, i) => ({
      point,
      cleanPct: (point.pageviews / top) * 100,
      excludedPct: (point.excluded_pageviews / top) * 100,
      tick: (points.length - 1 - i) % every === 0 ? DateFormat.shortDay(point.date) : '',
    }));
  }

  static gap(count: number): string {
    return count <= 7 ? '14px' : count <= 31 ? '4px' : '2px';
  }
}

/**
 * 每天的浏览量（设计稿 04 · 趋势）：堆叠柱，下段 clean、上段被排除的；段间 2px 间隙、数据端 4px 圆角（dataviz 规范）；
 * 图例常在；每根柱子悬停出提示（日期 · 两段的数）；UTC 天。
 */
export const TrendChart: React.FC<{ points: DailyPoint[] }> = ({ points }) => {
  const [hover, setHover] = useState<number | null>(null);
  const top = TrendScale.top(points);
  const bars = TrendScale.bars(points, top);
  const gap = TrendScale.gap(points.length);
  const clean = points.reduce((sum, p) => sum + p.pageviews, 0);
  const excluded = points.reduce((sum, p) => sum + p.excluded_pageviews, 0);

  return (
    <Card as="section" aria-labelledby="hm-trend" className="flex flex-col gap-3.5 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <CardTitle id="hm-trend">Pageviews per day</CardTitle>
        <div className="flex flex-wrap gap-4 text-xs text-body">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-[3px] bg-verdict-clean" />
            Human
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-[3px] bg-verdict-bot" />
            Not human (suspect, bot, crawler)
          </span>
        </div>
      </div>
      <div className="flex gap-2.5">
        <div aria-hidden="true" className="flex h-[220px] min-w-9 flex-col justify-between text-right font-mono text-[10px] text-muted">
          <span>{NumberFormat.int(top)}</span>
          <span>{NumberFormat.int(top / 2)}</span>
          <span>0</span>
        </div>
        <div className="flex min-w-0 flex-auto flex-col gap-1.5">
          <div
            role="img"
            aria-label={`Pageviews per day over the last ${points.length} days: ${NumberFormat.int(clean)} human and ${NumberFormat.int(excluded)} not human.`}
            className="relative flex h-[220px] items-end border-b border-field bg-[linear-gradient(var(--color-line2)_1px,transparent_1px)] bg-[length:100%_110px]"
            style={{ gap }}
          >
            {bars.map((bar, i) => (
              <button
                type="button"
                key={bar.point.date}
                aria-label={`${DateFormat.longDay(bar.point.date)}: ${NumberFormat.int(bar.point.pageviews)} human, ${NumberFormat.int(bar.point.excluded_pageviews)} not human`}
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover(null)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
                className="relative flex h-full flex-1 cursor-default appearance-none flex-col justify-end gap-0.5 border-0 bg-transparent p-0 transition-opacity focus-visible:outline-2 focus-visible:outline-brand"
                style={{ opacity: hover === null || hover === i ? 1 : 0.55 }}
              >
                {bar.point.excluded_pageviews > 0 ? (
                  <span className="block rounded-t bg-verdict-bot" style={{ height: `${bar.excludedPct}%` }} />
                ) : null}
                <span
                  className={bar.point.excluded_pageviews > 0 ? 'block bg-verdict-clean' : 'block rounded-t bg-verdict-clean'}
                  style={{ height: `${bar.cleanPct}%` }}
                />
                {hover === i ? (
                  <span
                    role="tooltip"
                    className="absolute bottom-[calc(100%+8px)] left-1/2 z-10 flex -translate-x-1/2 flex-col gap-1 rounded-input bg-ink px-3 py-2.5 text-xs whitespace-nowrap text-on-brand shadow-[0_8px_24px_rgba(0,0,0,0.5)]"
                  >
                    <span className="font-mono text-[11px] text-muted-on-ink">{DateFormat.longDay(bar.point.date)}</span>
                    <span className="flex items-center gap-1.5">
                      <span className="size-2 rounded-sm bg-verdict-clean" />
                      Human {NumberFormat.int(bar.point.pageviews)}
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="size-2 rounded-sm bg-verdict-bot" />
                      Not human {NumberFormat.int(bar.point.excluded_pageviews)}
                    </span>
                  </span>
                ) : null}
              </button>
            ))}
          </div>
          <div aria-hidden="true" className="flex font-mono text-[10px] text-muted" style={{ gap }}>
            {bars.map((bar) => (
              <span key={bar.point.date} className="flex-1 overflow-hidden text-center whitespace-nowrap">
                {bar.tick}
              </span>
            ))}
          </div>
        </div>
      </div>
    </Card>
  );
};
