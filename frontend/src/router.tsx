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
    // 切页回顶、返回时恢复位置都要瞬间完成：tailwind.css 给 html 开了平滑滚动（只为页内锚点），
    // 默认的 'auto' 会跟随它，切页就会先显示新页面再慢慢滚上去
    scrollRestorationBehavior: 'instant',
    defaultPreload: 'intent',
  });
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
