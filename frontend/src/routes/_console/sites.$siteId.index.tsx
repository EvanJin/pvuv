import { createFileRoute } from '@tanstack/react-router';
import { SiteConfig } from '@/core/site/config';
import SiteDashboard from '@/pages/SiteDashboard';

/** `/sites/:siteId`：站点看板（设计稿 04）。 */
export const Route = createFileRoute('/_console/sites/$siteId/')({
  head: () => ({ meta: [{ title: `Dashboard — ${SiteConfig.NAME}` }] }),
  component: SiteDashboard,
});
