import type React from 'react';
import { Cx } from '@/core/ui/cx';

/** 按钮语义（对应设计稿 Kit 04 的 Btn）。 */
export type ButtonKind = 'primary' | 'ghost' | 'ink' | 'danger';
export type ButtonSize = 'm' | 'cta' | 'l';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  kind?: ButtonKind;
  size?: ButtonSize;
  /** 进行中：禁用并半透明（文案由调用方换成「Adding…」这类进行时）。 */
  busy?: boolean;
}

/**
 * 按钮（设计稿 Kit 04 · Btn）。
 *
 * - `primary`：紫底白字（配色 E），**一屏只放一个**；
 * - `ghost`：次要操作；
 * - `ink`：确认不可逆操作（删除确认框里），刻意不用主色；
 * - `danger`：打开危险操作的入口（「Delete site…」）。
 * 最小高度 44px（触控目标）。
 *
 * 尺寸对应设计稿里的三档内边距：
 * - `m`：Kit 原子默认（`10px 16px`，最小高 44），绝大多数按钮；
 * - `cta`：卡片里的主召唤（`12px 18px`，行高 1.5 → 高 45，宽比 `m` 多 4px），
 *   用于 Sites 空状态的「+ Add a site」与新建成功后的「Open dashboard →」（设计稿 03b / 03g）；
 * - `l`：落地页大按钮（`14px 20px`，最小高 48）。
 */
export class ButtonStyle {
  static readonly KIND: Record<ButtonKind, string> = {
    primary: 'bg-brand text-on-brand hover:bg-brand-h font-semibold',
    // 悬停用 raised（Flow v2 的 `.uv-btn-ghost:hover`）：配色 E 的 line2 与 surface 太接近，悬停看不出变化
    ghost: 'bg-surface text-ink border border-field hover:bg-raised font-semibold',
    ink: 'bg-ink text-on-ink hover:bg-body font-semibold',
    danger: 'bg-surface text-red border border-red hover:bg-red-bg font-semibold',
  };
  static readonly SIZE: Record<ButtonSize, string> = {
    m: 'min-h-11 px-4 text-sm',
    cta: 'min-h-11 px-[18px] py-3 text-sm leading-normal',
    l: 'min-h-12 px-5 text-[15px]',
  };

  static of(kind: ButtonKind, size: ButtonSize): string {
    return Cx.join(
      'inline-flex items-center justify-center gap-2 rounded-btn transition-colors cursor-pointer disabled:cursor-default disabled:opacity-60',
      ButtonStyle.KIND[kind],
      ButtonStyle.SIZE[size],
    );
  }
}

export const Button: React.FC<ButtonProps> = ({ kind = 'primary', size = 'm', busy, className, disabled, type, ...rest }) => (
  <button type={type ?? 'button'} disabled={disabled || busy} className={Cx.join(ButtonStyle.of(kind, size), className)} {...rest} />
);
