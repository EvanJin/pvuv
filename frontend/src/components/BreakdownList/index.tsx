import type React from 'react';
import { Tag, type TagTone } from '@/components/Tag';
import { NumberFormat } from '@/core/format/number-format';

/** 条形图里的一段：数值 + 判定色的背景类。 */
export interface BreakdownSegment {
  value: number;
  swatch: string;
}

/** 明细栏的一行。数值 = 各段之和。 */
export interface BreakdownListRow {
  key: string;
  label: string;
  /** 标签用等宽字（爬虫名这类标识符）。 */
  mono?: boolean;
  /** 跟在标签后的次要说明（运营方、AS 号），灰字。 */
  detail?: string;
  tag?: { text: string; tone: TagTone };
  /** 条形图下面的一句解释。 */
  help?: string;
  segments: BreakdownSegment[];
}

/**
 * 明细栏（设计稿 04 · Traffic quality 下方三栏，2026-12-03）：标题 + 图例 · 表头 · 每行标签与数值 + 按最大行归一的细条。
 *
 * 和 `TopList` 分开：TopList 是独立卡片、只有一种颜色、一个数值对（访客 · 浏览）；这里嵌在流量质量卡片里，
 * 一条细条可以分段（bot / suspect）、行上可带标记和解释。两者变化的原因不同，硬合会让参数越来越多。
 * 空列表时说一句 `emptyText`，不画空条。
 */
export const BreakdownList: React.FC<{
  title: string;
  legend: { name: string; swatch: string }[];
  headLabel: string;
  rows: BreakdownListRow[];
  emptyText: string;
  footnote: string;
}> = ({ title, legend, headLabel, rows, emptyText, footnote }) => {
  const totals = rows.map((row) => row.segments.reduce((sum, segment) => sum + segment.value, 0));
  const max = Math.max(0, ...totals);
  return (
    <div className="flex min-w-0 flex-col gap-2.5">
      <div className="flex min-h-5 flex-wrap items-center justify-between gap-3">
        <h3 className="m-0 font-display text-sm font-bold text-ink">{title}</h3>
        <span className="inline-flex gap-3 text-xs text-body">
          {legend.map((item) => (
            <span key={item.name} className="inline-flex items-center gap-1.5">
              <span className={`size-2.5 rounded-[3px] ${item.swatch}`} />
              {item.name}
            </span>
          ))}
        </span>
      </div>
      <div className="flex justify-between border-b border-line2 pb-2 font-mono text-[10px] tracking-[0.08em] text-muted">
        <span>{headLabel}</span>
        <span>VIEWS</span>
      </div>
      {rows.length === 0 ? <span className="text-[13px] text-muted">{emptyText}</span> : null}
      {rows.map((row, i) => (
        <div key={row.key} className="flex flex-col gap-1">
          <div className="flex justify-between gap-3 text-[13px]">
            <span className="inline-flex min-w-0 items-center gap-2">
              <span className={`truncate text-ink ${row.mono ? 'font-mono' : ''}`} title={row.label}>
                {row.label}
              </span>
              {row.detail ? <span className="whitespace-nowrap font-mono text-xs text-muted">{row.detail}</span> : null}
              {row.tag ? <Tag tone={row.tag.tone}>{row.tag.text}</Tag> : null}
            </span>
            <span className="whitespace-nowrap font-mono text-ink">{NumberFormat.int(totals[i])}</span>
          </div>
          <div className="h-1 rounded-full bg-line2">
            <div className="flex h-1 gap-0.5" style={{ width: `${max ? (totals[i] / max) * 100 : 0}%` }}>
              {row.segments
                .filter((segment) => segment.value > 0)
                .map((segment) => (
                  <div key={segment.swatch} className={`h-1 rounded-full ${segment.swatch}`} style={{ flex: `${segment.value} 1 0` }} />
                ))}
            </div>
          </div>
          {row.help ? <span className="text-xs leading-[1.45] text-muted">{row.help}</span> : null}
        </div>
      ))}
      <span className="text-xs leading-normal text-muted">{footnote}</span>
    </div>
  );
};
