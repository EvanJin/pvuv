import type { RootStore } from '@/stores/root-store';

/**
 * 路由上下文（`src/router.tsx` 建路由时给，loader / beforeLoad 里取）：这一次请求 / 这个页面的那一棵 store 树。
 * `-` 开头的文件不算路由（TanStack Router 的约定），路由目录里的辅助文件都这样命名。
 */
export interface RouterContext {
  stores: RootStore;
}
