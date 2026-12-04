import { injectable } from '@uvmeter/ioc';
import { makeAutoObservable } from 'mobx';
import type { ThemeMode, ThemePref } from '@/core/theme/domain';
import { ThemeDocument } from '@/core/theme/theme-document';

/**
 * 浅色 / 深色（设计稿 W2 ThemeToggle，2026-12-04）：用户的选择 + 设备当前的偏好 → 页面上实际的模式。会话级，刻意没有 `dispose`。
 *
 * 首屏的模式由 `<head>` 里的启动脚本定（`ThemeDocument.bootScript`），这个 store 在应用接管后才 `start()`：
 * 在构造器里读 localStorage 的话，客户端第一次渲染出的图标会和预渲染 HTML（一律是 System）对不上，React 报水合不一致。
 */
@injectable()
export class ThemeStore {
  /** 用户的选择；`start()` 之前（以及服务端）是缺省的跟随系统。 */
  pref: ThemePref = 'system';
  /** 设备当前偏好的模式（prefers-color-scheme），跟着系统设置实时变。 */
  systemMode: ThemeMode = 'dark';
  private media: MediaQueryList | null = null;

  constructor() {
    makeAutoObservable<ThemeStore, 'media'>(this, { media: false }, { autoBind: true });
  }

  /** 页面上实际的模式。 */
  get mode(): ThemeMode {
    return this.pref === 'system' ? this.systemMode : this.pref;
  }

  /** 应用接管后调用一次（根组件）：读记住的选择、开始跟随系统设置的变化。重复调用无效。 */
  start(): void {
    if (this.media) return;
    this.media = window.matchMedia(ThemeDocument.LIGHT_QUERY);
    this.media.addEventListener('change', this.onSystemChange);
    this.systemMode = this.media.matches ? 'light' : 'dark';
    this.pref = ThemeDocument.readPref();
    ThemeDocument.apply(this.mode);
  }

  /** 用户在 ThemeToggle 里选了一项：记住并立刻生效。 */
  choose(pref: ThemePref): void {
    this.pref = pref;
    ThemeDocument.writePref(pref);
    ThemeDocument.apply(this.mode);
  }

  /** 系统设置变了：只有在跟随系统时页面才跟着换，但 `systemMode` 总是更新（菜单里那句「现在是 …」要用）。 */
  private onSystemChange(event: MediaQueryListEvent): void {
    this.systemMode = event.matches ? 'light' : 'dark';
    if (this.pref !== 'system') return;
    ThemeDocument.apply(this.mode);
  }
}
