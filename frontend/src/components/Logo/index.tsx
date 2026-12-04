import type React from 'react';
import { SiteConfig } from '@/core/site/config';

/**
 * 标志 + 字标。图形是设计稿里画的占位（Design notes › OPEN 5：正式 Logo 待定），换图时只改这里。
 */
export const Logo: React.FC<{ size?: number }> = ({ size = 26 }) => (
  <span className="inline-flex items-center gap-2.5 text-ink">
    <svg width={size} height={size} viewBox="0 0 28 28" fill="none" aria-hidden="true">
      {/* 线条用 brand-text 不用 brand：深色底上 2px 的 #7C4DFF 线太暗（设计稿 v2 的 Logo 也是 #A88BFF）。
          用 stroke-* 类而不是 stroke="var(...)" 属性：颜色令牌是 @theme inline，--color-* 变量不一定存在（见 tailwind.css） */}
      <circle cx="14" cy="14" r="12.5" className="stroke-brand-text" strokeWidth="2" />
      <path d="M7 17a7 7 0 0 1 14 0" className="stroke-brand-text" strokeWidth="2" strokeLinecap="round" />
      <path d="M14 17l4-5" className="stroke-ink" strokeWidth="2" strokeLinecap="round" />
    </svg>
    <span className="font-display text-[19px] font-bold tracking-[-0.02em]">{SiteConfig.NAME}</span>
  </span>
);
