import type React from 'react';
import { Cx } from '@/core/ui/cx';

/** 卡片（设计稿 Kit 04 · Card）：surface 底、1px 边、16 圆角，无阴影。 */
export const Card: React.FC<React.HTMLAttributes<HTMLElement> & { as?: 'section' | 'div' }> = ({
  as: Tag = 'div',
  className,
  ...rest
}) => <Tag className={Cx.join('rounded-card border border-line bg-surface', className)} {...rest} />;

/** 卡片里的小标题（应用内标题克制：16px）。 */
export const CardTitle: React.FC<{ id?: string; children: React.ReactNode }> = ({ id, children }) => (
  <h2 id={id} className="m-0 font-display text-base font-bold text-ink">
    {children}
  </h2>
);

/** 等宽小字标签（设计稿 Kit 04 · Mono），用于区块 kicker 与表头。 */
export const Kicker: React.FC<{ children: React.ReactNode; tone?: 'brand' | 'muted' | 'red' }> = ({ children, tone = 'brand' }) => (
  <span
    className={Cx.join(
      'font-mono text-[10px] tracking-[0.12em] uppercase',
      tone === 'brand' ? 'text-brand-text' : tone === 'red' ? 'text-red' : 'text-muted',
    )}
  >
    {children}
  </span>
);
