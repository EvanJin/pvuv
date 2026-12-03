import { SdkConfig } from './config';
import { IdentityStore } from './identity';
import { SignalCollector } from './signals';
import { Tracker } from './tracker';
import { Transport } from './transport';
import type { EventProps } from './wire';

/**
 * 挂在 `window.uvmeter` 上的公开 API：
 *
 * ```js
 * uvmeter.track('signup', { plan: 'free' });
 * uvmeter.identify('user_123');
 * uvmeter.reset();
 * ```
 *
 * 只暴露这三个方法，内部对象不外泄：站长代码依赖的只有这里，内部怎么改都不会破坏他们的集成。
 * 全局名 2026-12-02 随产品改名由 `humanmeter` 改为 `uvmeter`（当时 insight.js 尚未上线，没有站长在用旧名，故不保留别名）。
 */
export class Uvmeter {
  private constructor(private readonly tracker: Tracker) {}

  /** 读配置、装配、启动；配置无效时什么都不做（宿主页面不受影响）。重复引入脚本时只启动第一次。 */
  static boot(script: HTMLScriptElement | null): void {
    const host = window as unknown as { uvmeter?: Uvmeter };
    if (host.uvmeter) {
      return;
    }
    const config = SdkConfig.fromScript(script);
    if (!config) {
      return;
    }
    const tracker = new Tracker(config, new IdentityStore(), new SignalCollector(), new Transport(config.endpoint));
    host.uvmeter = new Uvmeter(tracker);
    tracker.start();
  }

  track(name: string, props?: EventProps): void {
    this.tracker.track(name, props);
  }

  identify(userId: string): void {
    this.tracker.identify(userId);
  }

  reset(): void {
    this.tracker.reset();
  }
}
