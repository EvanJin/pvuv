import { createFileRoute } from '@tanstack/react-router';
import Home from '@/pages/Home';
import { HomeSeo } from '@/pages/Home/seo';

/** `/`：公开落地页，构建时预渲染（见 vite.config.ts）。标题、描述、canonical、结构化数据在 `HomeSeo`。 */
export const Route = createFileRoute('/')({
  head: () => HomeSeo.head(),
  component: Home,
});
