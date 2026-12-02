import type { IngestEvent } from './wire';

/**
 * 攒批发送。
 *
 * - 满 {@link MAX_BATCH} 条或等 {@link FLUSH_MS} 就发一批（边缘单请求上限 20 条 / 64 KiB，这里留一半余量）；
 * - 页面要离开时（{@link flushOnExit}）用 `sendBeacon`，浏览器保证页面关掉后也会发出去；
 * - 一律 `Content-Type: text/plain`：属于「简单请求」，跨域不触发 CORS 预检，每次上报省一个来回；
 * - 发送失败静默丢弃：统计脚本不重试、不报错，不能因为上报失败影响宿主页面。
 */
export class Transport {
  private static readonly MAX_BATCH = 10;
  private static readonly FLUSH_MS = 3000;

  private queue: IngestEvent[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly endpoint: string) {}

  enqueue(event: IngestEvent): void {
    this.queue.push(event);
    if (this.queue.length >= Transport.MAX_BATCH) {
      this.flush(false);
      return;
    }
    if (this.timer === null) {
      this.timer = setTimeout(() => this.flush(false), Transport.FLUSH_MS);
    }
  }

  /** 页面隐藏 / 卸载 / 即将跳走时调用：用 beacon 把队列一次发完。 */
  flushOnExit(): void {
    this.flush(true);
  }

  private flush(exiting: boolean): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.queue.length === 0) {
      return;
    }
    const batch = this.queue;
    this.queue = [];
    const body = JSON.stringify(batch.length === 1 ? batch[0] : batch);
    if (exiting && typeof navigator.sendBeacon === 'function') {
      // sendBeacon 返回 false 表示没排进队列（体积超限等），退回 keepalive fetch 再试一次
      if (navigator.sendBeacon(this.endpoint, new Blob([body], { type: 'text/plain' }))) {
        return;
      }
    }
    fetch(this.endpoint, {
      method: 'POST',
      body,
      headers: { 'Content-Type': 'text/plain' },
      keepalive: true,
      credentials: 'omit',
      mode: 'cors',
    }).catch(() => {
      // 静默丢弃，见类注释
    });
  }
}
