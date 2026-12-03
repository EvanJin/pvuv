import { HttpClient } from '@uvmeter/http-client';
import { Ioc } from '@uvmeter/ioc';
import { createContext, useContext } from 'react';
import { Http } from '@/core/http-client';
import { RootStore } from '@/stores/root-store';

/**
 * store 树的取得方式（照 meme 的 `StoreRegistry`）。
 *
 * - **浏览器**：模块级单例，单用户、与页面同生命周期；
 * - **服务端**（构建期预渲染）：每次新建一棵，服务端替许多访客渲染，单例会串号。
 *
 * 懒解析：不在模块顶层建容器，等首次用到再建（容器里的绑定在模块求值时可能还没就位）。
 */
export class StoreRegistry {
  private static root: RootStore | undefined;

  static resolve(): RootStore {
    if (typeof window === 'undefined') return StoreRegistry.create();
    if (!StoreRegistry.root) StoreRegistry.root = StoreRegistry.create();
    return StoreRegistry.root;
  }

  static create(): RootStore {
    const container = Ioc.container();
    // `HttpClient` 不带 DI 装饰器（它服务两套 DI），容器的 autobind 认不出它，必须显式绑定
    container.bind(HttpClient).toConstantValue(Http.client());
    return container.get(RootStore);
  }
}

/** store 上下文：根路由把这一次请求 / 这个页面的那一棵树交给组件。 */
export const StoreContext = createContext<RootStore | null>(null);

/**
 * 取 store 树（React hook，框架强制的函数形态）。组件里配合 `observer` 使用。
 */
export const useStores = (): RootStore => {
  const ctx = useContext(StoreContext);
  return ctx ?? StoreRegistry.resolve();
};
