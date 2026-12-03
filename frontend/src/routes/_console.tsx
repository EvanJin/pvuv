import { createFileRoute } from '@tanstack/react-router';
import ConsoleLayout from '@/layouts/ConsoleLayout';
import ConsolePending from '@/layouts/ConsoleLayout/ConsolePending';
import ServerUnreachable from '@/pages/ServerUnreachable';
import { RouteGuards } from '@/routes/-guards';

/**
 * 控制台外壳（不占地址的布局路由）：侧栏 280 + 顶条（设计稿 W0），以及**控制台唯一的登录守卫**。
 * 只在浏览器渲染：要先确认身份，且控制台不进搜索索引。
 * 守卫里确认身份时服务器没响应（`ServerUnreachableError`）由 `errorComponent` 接住，给重试。
 * 确认身份超过 `pendingMs` 才出进度条：本地与正常网络下几十毫秒就确认完，一闪而过的进度条比空白更晃。
 */
export const Route = createFileRoute('/_console')({
  ssr: false,
  beforeLoad: RouteGuards.requireSignIn,
  head: () => ({ meta: [{ name: 'robots', content: 'noindex' }] }),
  component: ConsoleLayout,
  pendingComponent: ConsolePending,
  pendingMs: 200,
  errorComponent: ServerUnreachable,
});
