import { Link, useParams } from '@tanstack/react-router';
import { observer } from 'mobx-react';
import { useEffect } from 'react';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Notice } from '@/components/Notice';
import { Segmented } from '@/components/Segmented';
import { DashboardBody, DashboardEmpty, DashboardSkeleton } from '@/pages/SiteDashboard/sections';
import { useStores } from '@/stores';
import { DashboardStore } from '@/stores/dashboard';

/**
 * 站点看板（设计稿 04）。按状态画：加载中骨架（04a）· 还没有数据（04b）· 加载失败 + 重试（04c）· 有数据。
 * 时间段 7 / 30 / 90 天，按 UTC 天。站点不存在或不属于自己（后端统一 404）时给一句话和回列表的入口。
 */
const SiteDashboard = observer(() => {
  const { siteId } = useParams({ from: '/_console/sites/$siteId/' });
  const { dashboard, sites } = useStores();
  const site = sites.find(siteId);
  const missing = sites.loaded && !site;

  useEffect(() => {
    if (!missing) void dashboard.load(siteId);
    return () => dashboard.dispose();
  }, [siteId, missing]);

  if (missing) {
    return (
      <main className="px-8 py-7">
        <Card className="flex max-w-[480px] flex-col gap-3 p-7">
          <h1 className="m-0 font-display text-xl font-bold text-ink">Site not found</h1>
          <p className="m-0 text-sm text-muted">It may have been deleted, or it belongs to another account.</p>
          <Link to="/sites">← All sites</Link>
        </Card>
      </main>
    );
  }

  return (
    <main data-screen-label="04 Site dashboard" className="flex flex-col gap-5 px-8 py-7">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="m-0 font-display text-[22px] font-bold tracking-[-0.01em] text-ink">{site?.name ?? '…'}</h1>
          <span className="text-[13px] text-muted">{site ? `${site.allowed_domains.join(', ')} · days in UTC` : ' '}</span>
        </div>
        <Segmented
          label="Period"
          value={dashboard.days}
          onPick={dashboard.setDays}
          options={DashboardStore.PERIODS.map((days) => ({ value: days, label: `${days} days` }))}
        />
      </div>

      {dashboard.status === 'error' ? (
        <Notice
          title="Couldn’t load the numbers"
          action={
            <Button kind="ghost" onClick={dashboard.retry}>
              Try again
            </Button>
          }
        >
          {dashboard.failure === 'unreachable' ? 'The server didn’t answer in time.' : 'The server hit an error while counting.'} Your data
          is safe — collection keeps running.
        </Notice>
      ) : null}
      {dashboard.status === 'loading' ? <DashboardSkeleton /> : null}
      {dashboard.status === 'empty' ? <DashboardEmpty siteId={siteId} /> : null}
      {dashboard.status === 'ready' && dashboard.data ? <DashboardBody data={dashboard.data} /> : null}
    </main>
  );
});

export default SiteDashboard;
