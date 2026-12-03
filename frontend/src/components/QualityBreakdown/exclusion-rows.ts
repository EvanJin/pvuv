import type { BreakdownListRow } from '@/components/BreakdownList';
import { SignalMeta } from '@/core/stats/signal';
import { VerdictMeta } from '@/core/stats/verdict';
import type { CrawlerRow, NetworkRow, SignalRow } from '@/repositories/stats/schema';

/**
 * 把 `stats/breakdown` 接口的三组行转成明细栏要画的行（设计稿 04，2026-12-03）。
 *
 * 只被 `QualityBreakdown` 用，所以放在它的目录里；判断「其他」行、AS 号缺失这些都在这里收口，组件只管画。
 * 设计稿「其他」行写的是「4 more names」「212 more」：后端没有给归并了多少个名字 / 网络（要多一条 count 查询），
 * 这里按实际能拿到的说成「unrecognised or smaller」，不编数字。
 */
export class ExclusionRows {
  static crawlers(rows: CrawlerRow[]): BreakdownListRow[] {
    const swatch = VerdictMeta.look('crawler').swatch;
    return rows.map((row) => {
      const segments = [{ value: row.pageviews, swatch }];
      if (row.name === null) {
        return { key: '(other)', label: 'Other crawlers', detail: 'unrecognised or smaller', segments };
      }
      return { key: row.name, label: row.name, mono: true, detail: row.operator ?? undefined, segments };
    });
  }

  static signals(rows: SignalRow[]): BreakdownListRow[] {
    return rows.map((row) => {
      const look = SignalMeta.of(row.signal);
      return {
        key: row.signal,
        label: look.name,
        help: look.help || undefined,
        tag: row.hard ? { text: 'Always bot', tone: 'danger' as const } : undefined,
        segments: ExclusionRows.split(row.bot_pageviews, row.suspect_pageviews),
      };
    });
  }

  static networks(rows: NetworkRow[]): BreakdownListRow[] {
    return rows.map((row) => {
      const segments = ExclusionRows.split(row.bot_pageviews, row.suspect_pageviews);
      if (row.is_other) {
        return { key: '(other)', label: 'Other networks', segments };
      }
      // 边缘没拿到 cf 信息时（本地 wrangler dev、极少数请求）两者都为空
      const asn = row.asn === null ? undefined : `AS${row.asn}`;
      return {
        key: asn ?? '(unknown)',
        label: row.as_organization ?? (asn ? 'Unnamed network' : 'Unknown network'),
        detail: asn,
        tag: row.datacenter ? { text: 'Data center', tone: 'outline' as const } : undefined,
        segments,
      };
    });
  }

  /** bot 在前、suspect 在后，与图例顺序一致。 */
  private static split(bot: number, suspect: number): BreakdownListRow['segments'] {
    return [
      { value: bot, swatch: VerdictMeta.look('bot').swatch },
      { value: suspect, swatch: VerdictMeta.look('suspect').swatch },
    ];
  }
}
