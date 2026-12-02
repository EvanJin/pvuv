import { createFileRoute } from '@tanstack/react-router';
import { SiteConfig } from '@/core/site/config';
import Login from '@/pages/Login';
import { RouteGuards } from '@/routes/-guards';

/** `/login`：只给游客看；已登录的人送回控制台。只在浏览器渲染（要先确认身份）。 */
export const Route = createFileRoute('/login')({
  ssr: false,
  validateSearch: RouteGuards.loginSearch,
  beforeLoad: RouteGuards.guestOnly,
  head: () => ({ meta: [{ title: `Sign in — ${SiteConfig.NAME}` }, { name: 'robots', content: 'noindex' }] }),
  component: Login,
});
