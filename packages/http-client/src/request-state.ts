import type { HttpResponse } from './domain/response';
import { makeAutoObservable, runInAction } from 'mobx';

/**
 * 单个接口调用的请求状态。
 *
 * 一般不直接 `new`,而是由 {@link RequestState} 按操作键懒创建 —— store 里只留
 * 一个 map 字段,加接口不用加字段。
 *
 * 用**组合**而不是让 store 继承基类,两个原因:
 * 1. mobx 的 `makeAutoObservable` 对有父类的类直接抛
 *    `'makeAutoObservable' can only be used for classes that don't have a superclass`。
 *    走继承就得全面改用 `makeObservable` 手写注解表,新加字段忘了注解不会报错、
 *    UI 静默不更新 —— 这类失败要避免。
 * 2. 继承只能给 store 挂**一份**状态,满足不了「每个请求的 loading 相互独立」。
 *
 * 也刻意不进 DI 容器:容器是 `defaultScope: 'Singleton'`,注册进去会让所有 store
 * 共用同一份 `loading`,正是这里要避免的串扰。
 *
 * ## 为什么和 HttpClient 同包
 *
 * 判据是**变化的原因**,不是「它 import 了什么库」:本类消费的是信封的
 * `code` / `message` / `data`,信封契约一改它就得跟着改 —— 与传输层同因变化,
 * 所以同包。mobx 依赖是这个归属的**结果**,不是决定归属的理由。
 *
 * ⚠️ mobx 是本包的**普通 dependency,不是 peerDependency**。语义上它更该是 peer
 * (必须与宿主同一个实例,否则这里创建的 observable 不被应用侧的 `observer` 识别),
 * 但 bun 默认的 **isolated** 布局下 peer 不会被装进 `packages/http-client/node_modules`,
 * 而模块解析是从本包目录发起的、走不到 `frontend/node_modules` —— 结果是
 * `Module not found: Can't resolve 'mobx'`,dev server 直接崩(已实测)。
 *
 * 声明成普通依赖后,bun 把两处都软链到同一个 `.bun/mobx@<ver>/` 存储条目,
 * 物理上仍是同一份模块,单例语义不受影响。**前提是版本对齐** —— 升级 mobx 时
 * 本包与 frontend 必须同步改,否则会出现两份实例,症状是「状态变了但组件不重渲」。
 */
export class RequestStateEntry {
  /** 是否有请求在途。由 {@link run} 全权管理,外部只读。 */
  loading = false;

  /** 失败原因,直接取后端 `message`;异常时取 message。成功时为空串。 */
  errorMsg = '';

  /** 传输层失败(负码:断网/超时/解析失败)可重试;业务拒绝(非负码)重试无意义。 */
  canRetry = false;

  constructor() {
    // autoBind 让 run 能直接当回调传递而不丢 this。
    makeAutoObservable(this, {}, { autoBind: true });
  }

  /**
   * 跑一次接口调用,自动接管 `loading` / `errorMsg` / `canRetry`。
   *
   * 几处不能省的细节:
   *
   * - **重入保护**:同一个操作已有请求在途时直接返回,避免快速连点导致状态互相覆盖。
   *   它只拦**本实例**,不同操作各有各的实例,互不阻塞。
   * - **`loading` 的复位放 `finally`**:重入保护意味着一旦某条退出路径漏了复位,
   *   本操作就永久卡在「加载中」,此后所有调用都被守卫拦掉,UI 既没错误提示也没
   *   重试入口。`finally` 保证正常返回 / 提前 return / 抛出三条路径全覆盖。
   * - **`await` 之后的赋值包 `runInAction`**:mobx 对 async 方法的 action 包裹只覆盖
   *   到第一个 `await`,之后的代码在 action 事务外。
   * - **仍然要 try/catch**:`HttpClient` 永不 reject,但从 store 到 client 之间还有
   *   inversify 的解析 —— `@inject` 找不到绑定时 `container.get()` 是同步 `throw`,
   *   不受「永不 reject」的承诺保护。这类通常是编程错误,但也必须让用户看得到、
   *   能重试,否则页面表现为「什么都没发生」,比明确报错更难排查。
   *
   * @param task - 实际发请求的动作,通常是 `() => this.repo.xxx()`。
   * @param onSuccess - 可选,仅在 `code === 0` 且 `data` 非空时调用。**同步段在 action
   *   事务内**,直接给 observable 赋值即可;也支持 async 回调 —— 返回 Promise 时本方法
   *   会 await 它,`loading` 覆盖到回调完成为止,回调里抛错同样落到 `errorMsg`。
   *   注意 async 回调里 `await` 之后的赋值已在事务外,需自己包 `runInAction`。
   * @returns **原样透传信封**(`{code, message, data}`),成功与业务失败都返回它 ——
   *   本方法只负责把状态记进槽位,不替调用方决定「失败就等于没有结果」。
   *   只有两种情况没有信封可透传,返回 `undefined`:被重入保护拦下(请求根本没发出去),
   *   以及 `task` 抛异常(原因已落在 {@link errorMsg} 上)。
   */
  async run<T>(
    task: () => Promise<HttpResponse<T>>,
    onSuccess?: (data: T) => void | Promise<void>,
  ): Promise<HttpResponse<T> | undefined> {
    if (this.loading) {
      return undefined;
    }

    runInAction(() => {
      this.loading = true;
    });

    try {
      const res = await task();

      // runInAction 会把回调的返回值透传出来,借它拿到 onSuccess 同步段可能返回的
      // Promise;判码结果不用带出来,信封本身最后原样返回。
      const pending = runInAction(() => {
        // `res.data === null` 这半边是防御性的:挂了 schema 时不合契约会被判成 -3,
        // 没挂时 HttpClient 会把缺失的 data 兜底成 `{}`,两条路径下理论上都不会命中。
        // 留着它是为了不依赖这份「理论上」。
        if (res.code !== 0 || res.data === null) {
          this.errorMsg = res.message;
          this.canRetry = res.code < 0;
          return undefined;
        }

        const running = onSuccess?.(res.data);
        this.errorMsg = '';
        this.canRetry = false;
        return running;
      });

      // async onSuccess 的异步续段也算在本次请求里:完成前 loading 保持 true,
      // 抛错走下面 catch 落进 errorMsg,而不是变成 unhandled rejection。
      if (pending) {
        await pending;
      }
      return res;
    } catch (error) {
      runInAction(() => {
        this.errorMsg = error instanceof Error ? error.message : String(error);
        this.canRetry = true;
      });
      return undefined;
    } finally {
      runInAction(() => {
        this.loading = false;
      });
    }
  }

  /**
   * 把三个字段复位成初始值。供 store 的 `dispose()` 调用。
   *
   * ⚠️ **不会取消在途请求**。复位后旧请求回来仍会走完 `run` 的 finally,并且
   * `onSuccess` 仍会往 store 里写数据。真正要防的是「卸载后旧响应把新数据盖掉」,
   * 那需要请求级取消或代次校验,本层给不了。
   *
   * `loading` 一并清掉意味着**重入保护同时失效**:复位后立刻发同名请求,会与在途的
   * 那一发并存。这是刻意的取舍 —— 页面已经卸载,卡在 `loading: true` 的槽位会让下次
   * 进入永远发不出请求,比并存两发严重得多。
   */
  reset(): void {
    this.loading = false;
    this.errorMsg = '';
    this.canRetry = false;
  }
}

/**
 * 一组按操作区分的请求状态。
 *
 * store 只声明**一个**这样的字段,每个接口调用按 key 各自占一个槽位,槽位懒创建。
 * 新增接口不需要在 store 上加字段。
 *
 * `K` 通常直接取 repository 的方法名 —— `new RequestState<keyof AuthRepository>()`。
 * 这样 key 拼错是编译期错误,repository 加方法则自动多出可用的 key,两边不会漂移。
 *
 * **store 注入多个 repository 时也只要一个字段**:`keyof (A & B)` 等价于
 * `keyof A | keyof B`。代价是两个 repo 若有同名方法会共用一个槽位 —— 方法名按域起名
 * 就不会撞。
 *
 * 用法:
 * ```ts
 * readonly state = new RequestState<keyof AuthRepository>();
 * await this.state.run('login', () => this.repo.login(params), (s) => { this.user = s.user; });
 * // 组件里
 * const req = stores.auth.state.of('login');
 * req.loading / req.errorMsg / req.canRetry
 * ```
 */
export class RequestState<K extends PropertyKey> {
  /**
   * 槽位表。
   *
   * **刻意不做成 observable**:`of()` 会在首次访问时创建槽位,而页面通常正是在渲染期
   * 第一次读它;表若是 observable,这就成了「渲染中修改 observable」,mobx 会告警且
   * 容易引出重渲染循环。订阅关系落在每个 {@link RequestStateEntry} 自身上就够了 ——
   * 槽位一旦建立就不再变动,UI 需要的响应式全部来自槽位内部的三个字段。
   */
  private readonly states = new Map<K, RequestStateEntry>();

  /**
   * 取某个操作的请求状态,槽位不存在时创建。
   *
   * 同一个 key 恒返回同一个实例,页面里重复调用不会产生新对象、也不会打断订阅。
   */
  of(key: K): RequestStateEntry {
    const existing = this.states.get(key);
    if (existing) {
      return existing;
    }
    const created = new RequestStateEntry();
    this.states.set(key, created);
    return created;
  }

  /**
   * 跑一次接口调用,状态记在 `key` 对应的槽位上。
   *
   * 语义与 {@link RequestStateEntry.run} 完全一致,只是省掉先 `of(key)` 再 `run` 两步。
   * 重入保护按槽位算:同一个 key 连点会被吞掉,不同 key 并发互不阻塞。
   */
  run<T>(
    key: K,
    task: () => Promise<HttpResponse<T>>,
    onSuccess?: (data: T) => void | Promise<void>,
  ): Promise<HttpResponse<T> | undefined> {
    return this.of(key).run(task, onSuccess);
  }

  /**
   * 复位所有槽位。注意事项见 {@link RequestStateEntry.reset}。
   *
   * **逐个复位而不是把表清空**:槽位实例会被组件在渲染期通过 {@link of} 读走并订阅。
   * 清表的话下次 `of()` 返回的是**新实例**,而组件订阅的是旧实例 —— 旧实例此后永远
   * 不变,组件也就永远不会因为新请求而重渲,表现为「页面卡在骨架上,数据其实早回来了」。
   */
  reset(): void {
    this.states.forEach((entry) => entry.reset());
  }
}
