import { createFileRoute } from '@tanstack/react-router';
import Pricing from '@/pages/Pricing';
import { PricingSeo } from '@/pages/Pricing/seo';

/** `/pricing`：公开的定价页，构建时预渲染。标题、描述、结构化数据在 `PricingSeo`。 */
export const Route = createFileRoute('/pricing')({
  head: () => PricingSeo.head(),
  component: Pricing,
});
