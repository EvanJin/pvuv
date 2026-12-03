import { createFileRoute } from '@tanstack/react-router';
import Docs from '@/pages/Docs';
import { DocsSeo } from '@/pages/Docs/seo';

/** `/docs/install-analytics-script`：公开的安装指南，构建时预渲染。标题、描述、结构化数据在 `DocsSeo`。 */
export const Route = createFileRoute('/docs/install-analytics-script')({
  head: () => DocsSeo.head(),
  component: Docs,
});
