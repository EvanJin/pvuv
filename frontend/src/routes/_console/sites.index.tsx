import { createFileRoute } from '@tanstack/react-router';
import { SiteConfig } from '@/core/site/config';
import Sites from '@/pages/Sites';

/** `/sites`：站点列表（设计稿 03）。 */
export const Route = createFileRoute('/_console/sites/')({
  head: () => ({ meta: [{ title: `Sites — ${SiteConfig.NAME}` }] }),
  component: Sites,
});
