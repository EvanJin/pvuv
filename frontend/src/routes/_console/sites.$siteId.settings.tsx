import { createFileRoute } from '@tanstack/react-router';
import { SiteConfig } from '@/core/site/config';
import SiteSettings from '@/pages/SiteSettings';

/** `/sites/:siteId/settings`：站点设置与嵌入代码（设计稿 05）。 */
export const Route = createFileRoute('/_console/sites/$siteId/settings')({
  head: () => ({ meta: [{ title: `Settings & code — ${SiteConfig.NAME}` }] }),
  component: SiteSettings,
});
