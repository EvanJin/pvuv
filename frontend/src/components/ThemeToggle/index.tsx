import { observer } from 'mobx-react';
import type React from 'react';
import { useEffect, useId, useRef, useState } from 'react';
import type { ThemePref } from '@/core/theme/domain';
import { Cx } from '@/core/ui/cx';
import { useStores } from '@/stores';

/** 三个选项与它们在按钮上的图标（图标表示**选择**，不是解析后的模式：这样「跟随系统」也看得出来）。 */
class ThemeOptions {
  static readonly ITEMS: ReadonlyArray<{ pref: ThemePref; label: string }> = [
    { pref: 'system', label: 'System' },
    { pref: 'light', label: 'Light' },
    { pref: 'dark', label: 'Dark' },
  ];

  static label(pref: ThemePref): string {
    return ThemeOptions.ITEMS.find((item) => item.pref === pref)?.label ?? 'System';
  }

  /** 显示器 = System · 太阳 = Light · 月亮 = Dark（设计稿 W2）。 */
  static icon(pref: ThemePref): React.ReactNode {
    if (pref === 'light') {
      return (
        <>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
        </>
      );
    }
    if (pref === 'dark') return <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />;
    return (
      <>
        <rect x="3" y="4" width="18" height="12" rx="2" />
        <path d="M8 20h8M12 16v4" />
      </>
    );
  }
}

/**
 * 主题切换（设计稿 W2 ThemeToggle，2026-12-04）：公开站页头（Sign in 前）与控制台顶条（账号前）共用。
 * 44 × 44 的图标按钮，点开是 System / Light / Dark 三项（当前项打勾）和一句「System 现在是什么」。选一项或再点按钮关闭；
 * 点别处、按 Esc 也关（Esc 后焦点回到按钮）。
 *
 * 与原型的差别：原型的菜单项是 `menuitemradio`；这里用「展开按钮 + 一组 `aria-pressed` 按钮（fieldset）」——`role="menu"` 要求方向键漫游、
 * Tab 离开即关，三项的小菜单用 Tab 走就够了，少一套键盘逻辑也少一处出错。
 *
 * 不做成「太阳 / 月亮」二态开关：它表达不了「跟随设备」，而那是产品负责人定的缺省（「Follow system + manual toggle」）。
 */
export const ThemeToggle = observer(() => {
  const { theme } = useStores();
  const [open, setOpen] = useState(false);
  // 挂载前一律按 System 画：预渲染 HTML 里是 System（服务端不知道访客的选择），而页头所在的块是懒加载的，水合时
  // ThemeStore 可能已经读到了记住的选择——直接用 theme.pref 会和 HTML 对不上（实测 React 报 hydration mismatch）
  const [mounted, setMounted] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const shown: ThemePref = mounted ? theme.pref : 'system';

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (wrapper.current?.contains(event.target as Node)) return;
      setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const pick = (pref: ThemePref) => {
    theme.choose(pref);
    setOpen(false);
  };

  return (
    <div ref={wrapper} className="relative inline-flex">
      <button
        ref={button}
        type="button"
        aria-label={`Theme: ${ThemeOptions.label(shown)}`}
        aria-expanded={open}
        // 菜单关着时不在 DOM 里，aria-controls 只在打开时指向它
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen(!open)}
        className={Cx.join(
          'grid size-11 cursor-pointer place-items-center rounded-btn text-body hover:bg-raised hover:text-ink',
          open && 'bg-raised text-ink',
        )}
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          {ThemeOptions.icon(shown)}
        </svg>
      </button>
      {open ? (
        // fieldset + 隐藏 legend 给这组按钮一个名字（同 Segmented），读屏读「Theme, Light, pressed」
        <fieldset
          id={menuId}
          className="absolute top-[calc(100%+6px)] right-0 z-40 m-0 flex min-w-[208px] flex-col gap-0.5 rounded-btn border border-line bg-surface p-1.5 shadow-[0_12px_32px_rgba(0,0,0,0.28)]"
        >
          <legend className="sr-only">Theme</legend>
          {ThemeOptions.ITEMS.map((item) => {
            const on = item.pref === shown;
            return (
              <button
                key={item.pref}
                type="button"
                aria-pressed={on}
                onClick={() => pick(item.pref)}
                className="flex min-h-10 cursor-pointer items-center gap-2.5 rounded-lg px-2.5 text-left text-sm text-ink hover:bg-raised"
              >
                <span className="flex-auto">{item.label}</span>
                {on ? (
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                    className="text-brand-text"
                  >
                    <path d="M5 12l5 5 9-10" />
                  </svg>
                ) : null}
              </button>
            );
          })}
          <span className="mt-1 border-t border-line px-2.5 pt-1.5 pb-1 text-xs leading-normal text-muted">
            System follows your device — {theme.systemMode} right now.
          </span>
        </fieldset>
      ) : null}
    </div>
  );
});
