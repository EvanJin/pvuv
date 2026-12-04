import type { ThemeMode, ThemePref } from '@/core/theme/domain';

/**
 * 模式落到页面上的唯一一处：`<html data-theme>`（`tailwind.css` 据此换令牌的值）、地址栏颜色 `<meta name="theme-color">`、
 * 选择存在 localStorage 的哪个键。`ThemeStore` 与 `<head>` 里的启动脚本都按这里的约定做。
 */
export class ThemeDocument {
  /** localStorage 键。只存 `light` / `dark`；跟随系统 = 删掉这个键（读到别的值也当跟随系统）。 */
  static readonly STORAGE_KEY = 'uvmeter-theme';

  /** 浏览器地址栏 / 手机状态栏颜色 = 各模式的页面底色 ground（与 `tailwind.css` 的 `--uv-ground` 一致）。 */
  static readonly THEME_COLOR: Readonly<Record<ThemeMode, string>> = { dark: '#100e17', light: '#f7f6fb' };

  /** 设备偏好的媒体查询：命中 = 浅色。 */
  static readonly LIGHT_QUERY = '(prefers-color-scheme: light)';

  /** 把模式写到页面上。只在浏览器里调用。 */
  static apply(mode: ThemeMode): void {
    document.documentElement.dataset.theme = mode;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', ThemeDocument.THEME_COLOR[mode]);
  }

  /** 读记住的选择；存储不可用（隐私模式、被禁用）时按跟随系统。 */
  static readPref(): ThemePref {
    try {
      const saved = window.localStorage.getItem(ThemeDocument.STORAGE_KEY);
      return saved === 'light' || saved === 'dark' ? saved : 'system';
    } catch {
      return 'system';
    }
  }

  /** 记住选择；存不下就只对这次浏览生效，不报错（不是值得打扰用户的事）。 */
  static writePref(pref: ThemePref): void {
    try {
      if (pref === 'system') {
        window.localStorage.removeItem(ThemeDocument.STORAGE_KEY);
        return;
      }
      window.localStorage.setItem(ThemeDocument.STORAGE_KEY, pref);
    } catch {
      // 存储不可用：忽略
    }
  }

  /**
   * `<head>` 里的内联启动脚本：在首屏绘制前定好模式，页面不会先闪一下深色再变浅（或反过来）。
   *
   * 它是 `readPref` + `apply` 的纯 JS 重写，不能直接调用它们：这段在应用的 JS 加载之前就要跑完。所以两边的约定（键名、取值、
   * 地址栏颜色）都从本类的常量拼进来，改约定只改这里。预渲染 / 实时 SSR 的 HTML 里 `<html>` 不带 data-theme（服务端不知道
   * 访客的设备），由这段在浏览器里补上；React 接管时 `<html>` 要 `suppressHydrationWarning`。
   */
  static bootScript(): string {
    const key = JSON.stringify(ThemeDocument.STORAGE_KEY);
    const query = JSON.stringify(ThemeDocument.LIGHT_QUERY);
    const colors = JSON.stringify(ThemeDocument.THEME_COLOR);
    return (
      `(function(){var m;try{m=localStorage.getItem(${key})}catch(e){}` +
      `if(m!=='light'&&m!=='dark'){m=window.matchMedia&&matchMedia(${query}).matches?'light':'dark'}` +
      `document.documentElement.dataset.theme=m;` +
      `var t=document.querySelector('meta[name="theme-color"]');if(t)t.setAttribute('content',${colors}[m])})()`
    );
  }
}
