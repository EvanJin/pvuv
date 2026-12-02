import { createFileRoute } from '@tanstack/react-router';
import { SiteConfig } from '@/core/site/config';
import NotFound from '@/pages/NotFound';

/** 认不出的地址（Worker 对这些路径回 404 状态码，见 worker.ts）。 */
export const Route = createFileRoute('/$')({
  ssr: false,
  head: () => ({ meta: [{ title: `Page not found — ${SiteConfig.NAME}` }, { name: 'robots', content: 'noindex' }] }),
  component: NotFound,
});
