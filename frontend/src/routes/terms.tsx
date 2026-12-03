import { createFileRoute } from '@tanstack/react-router';
import Legal from '@/pages/Legal';
import { LegalSeo } from '@/pages/Legal/seo';

/** `/terms`：服务条款，公开、构建时预渲染。与 `/privacy` 共用 `pages/Legal`，只差文件。 */
export const Route = createFileRoute('/terms')({
  head: () => LegalSeo.head('terms'),
  component: () => <Legal doc="terms" />,
});
