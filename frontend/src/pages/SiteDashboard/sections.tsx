import { Link } from '@tanstack/react-router';
import type React from 'react';
import { Card, Kicker } from '@/components/Card';
import { CodeSnippet } from '@/components/CodeSnippet';
import { QualityBreakdown } from '@/components/QualityBreakdown';
import { StatTile } from '@/components/StatTile';
import { TopList } from '@/components/TopList';
import { TrendChart } from '@/components/TrendChart';
import { NumberFormat } from '@/core/format/number-format';
import { EmbedSnippet } from '@/core/site/config';
import type { DashboardData } from '@/stores/dashboard';

/**
 * 看板的几种状态各自的画法（页面 `index.tsx` 只按 `DashboardStore.status` 选一个）。
 */

/** 04a：骨架，形状与真实布局一致，数据到了不跳。 */
export const DashboardSkeleton: React.FC = () => (
  <div data-screen-label="04a Loading" aria-busy="true" className="flex flex-col gap-5">
    <div className="grid grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-3.5">
      {[0, 1, 2, 3, 4].map((i) => (
        <Card key={i} className="flex flex-col gap-2.5 p-[18px]">
          <div className="skeleton h-3 w-1/2" />
          <div className="skeleton h-7 w-[70%]" />
        </Card>
      ))}
    </div>
    <Card className="p-5">
      <div className="skeleton h-[220px]" />
    </Card>
  </div>
);

/** 04b：还没有数据 —— 三条自查 + 嵌入代码。 */
export const DashboardEmpty: React.FC<{ siteId: string }> = ({ siteId }) => (
  <Card data-screen-label="04b No data yet" className="flex flex-wrap gap-7 p-7">
    <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-2.5">
      <Kicker>Waiting for the first visit</Kicker>
      <h2 className="m-0 font-display text-xl font-bold text-ink">No pageviews yet</h2>
      <p className="m-0 text-sm leading-relaxed">
        Once the code is on your pages, visits show up here within a minute. If nothing arrives after you’ve loaded a page yourself, check
        these:
      </p>
      <ol className="m-0 pl-5 text-sm leading-[1.8]">
        <li>The script tag is inside &lt;head&gt; on the page you opened.</li>
        <li>The page’s domain is in this site’s domain list.</li>
        <li>An ad blocker on your browser isn’t blocking it.</li>
      </ol>
    </div>
    <div className="flex min-w-0 flex-[1_1_380px] flex-col gap-2.5">
      <CodeSnippet code={EmbedSnippet.forSite(siteId)} showCopy={false} />
      <Link to="/sites/$siteId/settings" params={{ siteId }} className="text-[13px]">
        Edit domains or copy the code
      </Link>
    </div>
  </Card>
);

/** 有数据：指标卡 · 趋势 · Top 页面 / 来源 · 流量质量。口径：除「Not human」外只算 clean。 */
export const DashboardBody: React.FC<{ data: DashboardData }> = ({ data }) => {
  const { overview } = data;
  const all = overview.pageviews + overview.excluded_pageviews;
  return (
    <>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-3.5">
        <StatTile label="Visitors" value={NumberFormat.int(overview.visitors)} note="Unique, humans only" />
        <StatTile label="Pageviews" value={NumberFormat.int(overview.pageviews)} note="Humans only" />
        <StatTile label="Sessions" value={NumberFormat.int(overview.sessions)} note="30 min of inactivity ends one" />
        <StatTile label="Avg. time on page" value={NumberFormat.duration(overview.avg_duration_ms)} note="Time the tab was visible" />
        <StatTile
          label="Not human"
          value={NumberFormat.int(overview.excluded_pageviews)}
          note={`${NumberFormat.percent(overview.excluded_pageviews, all)} of all pageviews`}
        />
      </div>
      <TrendChart points={data.daily} />
      <div className="grid grid-cols-[repeat(auto-fit,minmax(360px,1fr))] gap-4">
        <TopList
          title="Top pages"
          headLabel="PAGE"
          rows={data.pages.map((row) => ({
            key: `${row.hostname}${row.path}`,
            label: `${row.hostname}${row.path}`,
            visitors: row.visitors,
            pageviews: row.pageviews,
          }))}
        />
        <TopList
          title="Sources"
          headLabel="SOURCE"
          rows={data.sources.map((row) => ({ key: row.source, label: row.source, visitors: row.visitors, pageviews: row.pageviews }))}
          footnote="UTM source wins over the referring site. (direct) = no referrer, or a link from your own pages."
        />
      </div>
      <QualityBreakdown rows={data.quality} breakdown={data.breakdown} />
    </>
  );
};
