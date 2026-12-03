import { observer } from 'mobx-react';
import { useEffect, useState } from 'react';
import { ContentsList } from '@/components/ContentsList';
import { DateFormat } from '@/core/format/number-format';
import PublicLayout from '@/layouts/PublicLayout';
import { DocsContent } from '@/pages/Docs/content';
import { DocsSeo } from '@/pages/Docs/seo';
import EndCta from '@/pages/Docs/sections/EndCta';
import {
  CheckSection,
  CookiesSection,
  DomainSection,
  EventsSection,
  ExcludeSection,
  HoneypotSection,
  ReferenceSection,
  SpaSection,
  UsersSection,
} from '@/pages/Docs/sections/GuideSections';
import PasteScript from '@/pages/Docs/sections/PasteScript';
import { useStores } from '@/stores';

/**
 * 安装指南 `/docs/install-analytics-script`（设计稿 06，Flow v2 2026-12-03 产品负责人「加一个页面，将如何使用我们的 insight」）。
 * 左边页内目录，右边文章（最宽 760）；唯一的 H1 + 第一段直接回答「怎么加」。SEO 决定在 `DocsSeo`。
 *
 * 已登录的人看到的代码里直接填好自己站点的 ID：选哪个站点在这一层记（`#paste` 与 `#spa` 两处代码都要用），
 * 站点列表只在浏览器确认是已登录之后才去取；预渲染与访客看到的是占位符版。
 */
const Docs = observer(() => {
  const { auth, sites } = useStores();
  const [picked, setPicked] = useState<string | null>(null);

  useEffect(() => {
    if (auth.isLoggedIn) void sites.ensureLoaded();
  }, [auth.isLoggedIn, sites]);

  // 没选过就用第一个站点；选过的站点被删了（find 不到）也退回第一个
  const site = auth.isLoggedIn ? ((picked ? sites.find(picked) : undefined) ?? sites.sites[0]) : undefined;
  const siteId = site?.site_id ?? DocsContent.PLACEHOLDER_ID;

  return (
    <PublicLayout current="docs">
      <main className="mx-auto box-border flex w-full max-w-[1200px] flex-auto flex-wrap items-start gap-12 px-6 pt-10 pb-[72px]">
        <nav aria-label="On this page" className="min-w-0 max-w-[260px] flex-[1_1_220px] md:sticky md:top-[97px]">
          <ContentsList title="On this page" items={DocsContent.TOC} />
        </nav>

        <article className="flex min-w-0 max-w-[760px] flex-[999_1_560px] flex-col gap-10">
          <header className="flex flex-col gap-3.5">
            <nav aria-label="Breadcrumb" className="flex gap-2 text-[13px] text-muted">
              <span>Docs</span>
              <span aria-hidden="true">›</span>
              <span className="text-body">Install guide</span>
            </nav>
            <h1 className="m-0 font-display text-[44px] leading-[1.08] font-bold tracking-[-0.03em] text-ink max-md:text-[34px]">{DocsSeo.H1}</h1>
            <p className="m-0 text-[17px] leading-[1.65]">
              To add Uvmeter to your website, paste one script tag into the <code>&lt;head&gt;</code> of every page. Within a minute your first
              visit shows up on the dashboard, already labelled clean, suspect, bot or crawler.
            </p>
            <p className="m-0 text-sm text-muted">
              Updated <time dateTime={DocsSeo.UPDATED}>{DateFormat.calendarDay(DocsSeo.UPDATED)}</time> · 6 min read
            </p>
          </header>

          <PasteScript site={site} onPick={setPicked} />
          <CheckSection />
          <EventsSection />
          <UsersSection />
          <SpaSection siteId={siteId} />
          <ExcludeSection />
          <HoneypotSection />
          <DomainSection />
          <CookiesSection />
          <ReferenceSection />
          <EndCta />
        </article>
      </main>
    </PublicLayout>
  );
});

export default Docs;
