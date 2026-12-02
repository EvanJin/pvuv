import type { RequestMode } from './domain/request';

/**
 * 单闸门运行队列。
 *
 * 语义是一把「只挡后来者」的锁:`parallel` 请求借道闸门后立即并发发出;`serial`
 * 请求把闸门换成自己,此后**入队**的请求全部挂在它之后。刻意不等待已经在飞的
 * `parallel` 请求 —— 目标场景中 serial 是首个请求,本就没有在飞的请求;
 * 严格写锁需要额外维护在飞集合,属于 YAGNI。
 *
 * ⚠️ **闸门是「每个队列实例」一把,不是按 host 分的。** 一个 `HttpClient` 持有一个
 * 队列(见 `HttpClient` 的构造函数默认值),所以同一个 client 上的 serial 请求会
 * 挡住这个 client 的后续流量 —— 这正是意图。但如果哪天把同一个队列实例共享给
 * 两个不同网关的 client,针对网关 A 的 serial 请求会连带卡住与 A 无关的 B 流量。
 * 要那样做之前先把闸门改成按 baseURL 分桶。
 */
export class RequestQueue {
  /**
   * 闸门。
   *
   * serial 请求执行期间指向它的完成 promise,其余时间是一个已 resolve 的空 promise。
   * 始终是被 catch 过的,因此不会因为上一个请求失败而让后续 `then` 被跳过。
   */
  private gate: Promise<void> = Promise.resolve();

  /**
   * 按模式调度一次任务。
   *
   * @param mode - `'serial'` 独占闸门;`'parallel'` 借道闸门。
   * @param task - 真正发请求的回调。**入队时不执行**,闸门放行后才调用 ——
   *   调用方依赖这一点来保证 headers 取到的是最新状态。
   * @returns task 的结果,原样透传(含 rejection)。
   */
  async run<T>(mode: RequestMode, task: () => Promise<T>): Promise<T> {
    // 快照当前闸门:this.gate 随后可能被别的 serial 请求换掉,本次只等入队那一刻的那个。
    const gate = this.gate;

    if (mode === 'parallel') {
      await gate;
      return task();
    }

    // serial:接到当前闸门之后,并把闸门换成自己,于是此后入队者全部挂在本次之后。
    const running = gate.then(task);
    // 失败也必须放行 —— serial 请求抛错时若不打开闸门,后续请求会永久挂起。
    this.gate = running.then(
      () => undefined,
      () => undefined,
    );
    return running;
  }
}
