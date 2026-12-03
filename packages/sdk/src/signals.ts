import type { ClientSignals } from './wire';

/**
 * 前端真实性信号的采集。只记「有没有」，不记原始值、不做指纹，也不弹任何权限框。
 *
 * 每个信号对应边缘打分器（`uvmeter-core` 的 `Scorer`）里的一个位：webdriver 与 automation_globals、honeypot 是硬信号，
 * 命中直接判 bot；device_mismatch 加权；interacted 是信任减分。
 */
export class SignalCollector {
  /**
   * 无头浏览器 / 自动化框架常留下的全局变量。只查存在与否，名单里都是公开的已知残留。
   */
  private static readonly AUTOMATION_GLOBALS = [
    '_phantom',
    'callPhantom',
    '__nightmare',
    'domAutomation',
    'domAutomationController',
    '_selenium',
    '__selenium_unwrapped',
    '__webdriver_evaluate',
    '__driver_evaluate',
    '__fxdriver_unwrapped',
  ];
  /** 交互事件：任意一种发生过就算有交互。只监听一次，被动监听不影响滚动性能。 */
  private static readonly INTERACTIONS = ['pointerdown', 'keydown', 'scroll', 'touchstart'] as const;

  private interacted = false;
  private honeypot = false;

  /** 挂监听。蜜罐：站长可以在页面里放一个对真人不可见、带 `data-uv-honeypot` 的链接，点了它的就是脚本。 */
  start(): void {
    const mark = () => {
      this.interacted = true;
    };
    for (const type of SignalCollector.INTERACTIONS) {
      window.addEventListener(type, mark, { once: true, passive: true, capture: true });
    }
    document.addEventListener(
      'click',
      (event) => {
        const target = event.target as Element | null;
        if (target?.closest?.('[data-uv-honeypot]')) {
          this.honeypot = true;
        }
      },
      { capture: true },
    );
  }

  snapshot(): ClientSignals {
    return {
      webdriver: navigator.webdriver === true,
      automation_globals: SignalCollector.hasAutomationGlobals(),
      device_mismatch: SignalCollector.hasDeviceMismatch(),
      interacted: this.interacted,
      honeypot: this.honeypot,
    };
  }

  /** 全局变量残留，以及 ChromeDriver 往 document 上挂的 `$cdc_` / `cdc_` 前缀属性。 */
  private static hasAutomationGlobals(): boolean {
    const globals = window as unknown as Record<string, unknown>;
    if (SignalCollector.AUTOMATION_GLOBALS.some((name) => name in globals)) {
      return true;
    }
    return Object.keys(document).some((key) => key.startsWith('$cdc_') || key.startsWith('cdc_'));
  }

  /**
   * 设备矛盾：手机 UA 却没有触点；屏幕尺寸为 0。都是真机几乎不会出现的组合，单项命中只加权、不定罪。
   *
   * ⚠️ 刻意**不查**「窗口外框 outerWidth/outerHeight 为 0」（常被当作无头特征）：2026-12-02 在真 Chrome 里实测，
   * 在后台打开、还没显示过的标签页里它一开始就是 0，用户 Cmd+点击开新标签就会被误判。
   */
  private static hasDeviceMismatch(): boolean {
    const mobileUa = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);
    if (mobileUa && navigator.maxTouchPoints === 0) {
      return true;
    }
    return screen.width === 0 || screen.height === 0;
  }
}
