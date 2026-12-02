import { Link } from '@tanstack/react-router';
import { observer } from 'mobx-react';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Notice } from '@/components/Notice';
import { Tag } from '@/components/Tag';
import { DateFormat } from '@/core/format/number-format';
import { SiteConfig } from '@/core/site/config';
import { useStores } from '@/stores';

/**
 * 站点列表（设计稿 03）：标题栏右上「+ New site」；加载中画骨架（03a）；没有站点时是居中的空状态卡（03b）。
 * 卡片上刻意不放每个站点的访客数（要每站一次统计请求；看板一点就到，设计稿 03 的决定）。
 */
const Sites = observer(() => {
  const { sites } = useStores();
  const list = sites.state.of('list');
  const loading = !sites.loaded && !list.errorMsg;
  const empty = sites.loaded && sites.sites.length === 0;

  return (
    <main data-screen-label="03 Sites" className="flex flex-col gap-6 px-8 py-7">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="m-0 font-display text-[22px] font-bold tracking-[-0.01em] text-ink">Sites</h1>
          <span className="text-[13px] text-muted">Each site has its own embed code and dashboard.</span>
        </div>
        {sites.sites.length > 0 ? <Button onClick={sites.openCreate}>+ New site</Button> : null}
      </div>

      {list.errorMsg && !sites.loaded ? (
        <Notice
          title="Couldn’t load your sites"
          action={
            <Button kind="ghost" onClick={sites.load}>
              Try again
            </Button>
          }
        >
          {list.errorMsg}
        </Notice>
      ) : null}

      {loading ? (
        <div data-screen-label="03a Loading" aria-busy="true" className="grid grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-4">
          {[0, 1].map((i) => (
            <Card key={i} className="flex flex-col gap-3 p-5">
              <div className="skeleton h-5 w-[55%]" />
              <div className="skeleton h-3.5 w-[35%]" />
              <div className="skeleton h-6 w-[70%]" />
            </Card>
          ))}
        </div>
      ) : null}

      {empty ? (
        <div data-screen-label="03b Empty" className="flex justify-center py-12">
          <Card className="flex max-w-[440px] flex-col items-center gap-3.5 p-8 text-center">
            <h2 className="m-0 font-display text-xl font-bold text-ink">Add your first site</h2>
            <p className="m-0 text-sm leading-relaxed text-muted">
              Tell us which domains to accept visits from. You’ll get one line of code to paste into your pages.
            </p>
            <Button onClick={sites.openCreate}>+ Add a site</Button>
            <Link to="/" hash="how" className="text-[13px]">
              How {SiteConfig.NAME} works
            </Link>
          </Card>
        </div>
      ) : null}

      {sites.sites.length > 0 ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(320px,1fr))] gap-4">
          {sites.sites.map((site) => (
            <Link
              key={site.site_id}
              to="/sites/$siteId"
              params={{ siteId: site.site_id }}
              className="flex flex-col gap-3 rounded-card border border-line bg-surface p-5 text-body no-underline hover:border-brand hover:text-body"
            >
              <div className="flex items-center justify-between gap-3">
                <span className="truncate font-display text-lg font-bold text-ink">{site.name}</span>
                <Tag tone="neutral">{site.site_id}</Tag>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {site.allowed_domains.map((domain) => (
                  <span key={domain} className="rounded-full border border-field px-2.5 py-0.5 text-xs text-ink">
                    {domain}
                  </span>
                ))}
              </div>
              <div className="flex justify-between text-xs text-muted">
                <span>Added {DateFormat.added(site.created_at)}</span>
                <span className="font-semibold text-brand">Open dashboard →</span>
              </div>
            </Link>
          ))}
        </div>
      ) : null}
    </main>
  );
});

export default Sites;
