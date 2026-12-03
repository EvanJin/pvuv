import { injectable } from '@uvmeter/ioc';
import { makeAutoObservable } from 'mobx';

/**
 * 全站通知（toast）。会话级，刻意没有 `dispose`：换页时正在显示的通知不该被清掉（比如删完站点跳回列表时那一句）。
 *
 * 规则照 museify 2026-11-20 的决定（设计稿 Design notes 也记了）：顶部居中的亮绿胶囊，至少 6 秒、字越多越久（每字约 90 ms），
 * 指针停在上面时不消失，有 ✕ 立即关闭。只报「已开始 / 已完成」；错误与需要用户处理的事就地提示，不用 toast。
 */
@injectable()
export class UIStore {
  toastText: string | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;

  private static readonly MIN_MS = 6000;
  private static readonly PER_CHAR_MS = 90;
  /** 指针离开后再留的时间。 */
  private static readonly AFTER_HOVER_MS = 3000;

  constructor() {
    makeAutoObservable<UIStore, 'timer'>(this, { timer: false }, { autoBind: true });
  }

  toast(text: string): void {
    this.toastText = text;
    this.schedule(Math.max(UIStore.MIN_MS, text.length * UIStore.PER_CHAR_MS));
  }

  closeToast(): void {
    this.clearTimer();
    this.toastText = null;
  }

  /** 指针进入：停住；离开：再留一会儿。 */
  holdToast(holding: boolean): void {
    if (holding) {
      this.clearTimer();
      return;
    }
    this.schedule(UIStore.AFTER_HOVER_MS);
  }

  private schedule(ms: number): void {
    this.clearTimer();
    this.timer = setTimeout(() => this.closeToast(), ms);
  }

  private clearTimer(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }
}
