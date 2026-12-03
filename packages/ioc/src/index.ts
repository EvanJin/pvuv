/**
 * DI 容器包。2026-12-02 从 meme 仓的 `packages/ioc` 原样移植(只改了包名 scope),两仓前端的 DI 写法保持一致。
 *
 * 把 inversify 收在一个边界内:业务代码只从 `@uvmeter/ioc` 取容器与装饰器,**不直接
 * import inversify**。将来换实现或升大版本时,改动面收敛在本包(v6→v8 就删掉了
 * `interfaces` 命名空间、把 `autoBindInjectable` 改名成 `autobind`,若各处散着
 * import,这类改名会变成全仓扫雷)。
 *
 * `reflect-metadata` 必须在任何装饰器求值前完成加载 —— inversify v8 依然经
 * `Reflect.getOwnMetadata` / `defineMetadata` 存取绑定元数据(见
 * `@inversifyjs/reflect-metadata-utils`),并从 `design:paramtypes` 读构造参数类型
 * 来支持 `emitDecoratorMetadata` 推断。缺 polyfill 时报错发生在装饰器求值阶段,
 * 堆栈指向 inversify 内部、看不出根因。故放在本包入口第一行:任何 import 本包的
 * 模块都自动满足这个前置条件,调用方不必自己记得引它。
 *
 * ⚠️ 使用本包的 TS 项目必须开 `experimentalDecorators` + `emitDecoratorMetadata`
 * (见本包 tsconfig.json;frontend/backend 的 tsconfig 均已开)。
 */
import 'reflect-metadata';
import { Container, type ContainerOptions } from 'inversify';

/**
 * 容器工厂。
 *
 * **刻意不导出「全局单例容器」**(参考实现 cashloan_rn 的 `packages/ioc` 导出的是
 * 模块级 `export const ioc = new Container(...)`)——那是 React Native 场景:单进程、
 * 单用户、容器与进程同生命周期,全局单例最省事。本仓的 frontend 是 SSR 应用
 * (TanStack Start on Cloudflare Worker),**容器必须 per-request 构建**:模块级单例
 * 会让请求 A 解析出的 store 实例被请求 B 复用,造成用户数据串号 —— 这类泄漏不会报错,
 * 只会静默串数据。故本包只提供工厂,调用方(如 frontend 的 `getRouter()`)每请求建一个。
 *
 * 类而非自由函数:项目规范禁止模块级 free function(含 `create*` 工厂)。
 */
export class Ioc {
  /**
   * 建一个容器。
   *
   * 默认值的取舍:
   * - `defaultScope: 'Singleton'` —— 本容器承载 store / repository 这类应用级长生命周期
   *   对象,逐个 `.inSingletonScope()` 既啰嗦又容易漏,**漏掉会静默产生多份实例**
   *   (mobx 状态分裂,两个组件读到不同的数据,极难排查)。需要每次新建时在绑定处
   *   显式 `.inTransientScope()`。
   * - `autobind: true` —— 带 `@injectable()` 的具体类无需预先 bind,`container.get(X)`
   *   时按需自动绑定,省掉一份需要同步维护的注册清单。注意 inversify v8 的类型里
   *   `autobind` 只接受 `true`(不能传 `false`),要关掉就整个不传。
   *
   * @param options - 覆盖上面的默认值;传 `parent` 可建子容器。
   * @returns 新建的容器。
   */
  static container(options?: ContainerOptions): Container {
    return new Container({
      defaultScope: 'Singleton',
      autobind: true,
      ...options,
    });
  }
}

/**
 * 装饰器 / 值导出:业务代码统一从这里引,不要直接 `from 'inversify'`。
 *
 * **`@inject` 一律显式传 token,别依赖类型推断。** inversify 能从 `design:paramtypes`
 * 推断被注入的类型,但那要求编译器真的开了 `emitDecoratorMetadata` —— 而 frontend 是
 * UmiJS,构建走的是 babel/swc 而非 tsc,这项元数据**不会被产出**(cashloan_rn 在 RN +
 * Babel 下踩过同一个坑)。少写 token 在 tsc 下能过、一进构建就变成运行时解析失败,
 * 而且报错堆栈指向 inversify 内部、看不出根因。
 *
 * 本仓约定**直接用类本身当 token**(`@inject(UserRepository)`),省掉一份需要同步维护的
 * token 表;接口/类型别名运行时不存在,本来也只能用具体类或 symbol 当 token。
 */
export {
  Container,
  ContainerModule,
  LazyServiceIdentifier,
  bindingScopeValues,
  decorate,
  inject,
  injectable,
  multiInject,
  named,
  optional,
  postConstruct,
  preDestroy,
  tagged,
  unmanaged,
} from 'inversify';

/** 类型导出:同样只从本包出,业务代码不直接依赖 inversify 的类型入口。 */
export type {
  BindingScope,
  ContainerModuleLoadOptions,
  ContainerOptions,
  Factory,
  Newable,
  ResolutionContext,
  ServiceIdentifier,
} from 'inversify';
