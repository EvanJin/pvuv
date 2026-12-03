import { createFileRoute } from '@tanstack/react-router';
import Legal from '@/pages/Legal';
import { LegalSeo } from '@/pages/Legal/seo';

/** `/privacy`：隐私政策，公开、构建时预渲染。与 `/terms` 共用 `pages/Legal`，只差文件。 */
export const Route = createFileRoute('/privacy')({
  head: () => LegalSeo.head('privacy'),
  component: () => <Legal doc="privacy" />,
});
