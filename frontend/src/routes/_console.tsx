import { createFileRoute } from '@tanstack/react-router';
import ConsoleLayout from '@/layouts/ConsoleLayout';
import { RouteGuards } from '@/routes/-guards';

/**
 * 控制台外壳（不占地址的布局路由）：侧栏 280 + 顶条（设计稿 W0），以及**控制台唯一的登录守卫**。
 * 只在浏览器渲染：要先确认身份，且控制台不进搜索索引。
 */
export const Route = createFileRoute('/_console')({
  ssr: false,
  beforeLoad: RouteGuards.requireSignIn,
  head: () => ({ meta: [{ name: 'robots', content: 'noindex' }] }),
  component: ConsoleLayout,
});
