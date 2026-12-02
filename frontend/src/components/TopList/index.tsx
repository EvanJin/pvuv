import type React from 'react';
import { Card, CardTitle } from '@/components/Card';
import { NumberFormat } from '@/core/format/number-format';

export interface TopListRow {
  key: string;
  label: string;
  visitors: number;
  pageviews: number;
}

/**
 * Top 列表（设计稿 04 · Top pages / Sources）：每行标签 + 「访客 · 浏览」+ 一条按第一名归一的细条。
 * 空列表时给一句说明，不画空表。
 */
export const TopList: React.FC<{ title: string; headLabel: string; rows: TopListRow[]; footnote?: string }> = ({
  title,
  headLabel,
  rows,
  footnote,
}) => {
  const max = rows[0]?.pageviews ?? 0;
  const id = `hm-top-${title.toLowerCase().replace(/\s+/g, '-')}`;
  return (
    <Card as="section" aria-labelledby={id} className="flex min-w-0 flex-col gap-3 p-5">
      <CardTitle id={id}>{title}</CardTitle>
      <div className="flex justify-between border-b border-line2 pb-2 font-mono text-[10px] tracking-[0.08em] text-muted">
        <span>{headLabel}</span>
        <span>VISITORS · VIEWS</span>
      </div>
      {rows.length === 0 ? <span className="text-[13px] text-muted">Nothing in this period.</span> : null}
      {rows.map((row) => (
        <div key={row.key} className="flex flex-col gap-1">
          <div className="flex justify-between gap-3 text-[13px]">
            <span className="truncate text-ink" title={row.label}>
              {row.label}
            </span>
            <span className="font-mono whitespace-nowrap text-ink">
              {NumberFormat.int(row.visitors)} · {NumberFormat.int(row.pageviews)}
            </span>
          </div>
          <div className="h-1 rounded-full bg-line2">
            <div className="h-1 rounded-full bg-verdict-clean" style={{ width: `${max ? (row.pageviews / max) * 100 : 0}%` }} />
          </div>
        </div>
      ))}
      {footnote ? <span className="text-xs text-muted">{footnote}</span> : null}
    </Card>
  );
};
