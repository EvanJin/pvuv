import { createRouter } from '@tanstack/react-router';
import { routeTree } from '@/routeTree.gen';
import { StoreRegistry } from '@/stores';

/**
 * 建路由（TanStack Start 的约定入口，服务端每次构建、浏览器一次；框架要求的函数形态）。
 * store 树经路由上下文给 loader / beforeLoad，经根路由的 `StoreContext` 给组件。
 */
export function getRouter() {
  const stores = StoreRegistry.resolve();
  return createRouter({
    routeTree,
    context: { stores },
    scrollRestoration: true,
    defaultPreload: 'intent',
  });
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
