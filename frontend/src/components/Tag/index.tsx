import type React from 'react';
import { Cx } from '@/core/ui/cx';

export type TagTone = 'info' | 'neutral';

/**
 * 等宽小胶囊（设计稿 Kit 04 · Tag）：`info` 给 SOON / SAMPLE DATA 这类说明，`neutral` 给站点 ID。
 */
export const Tag: React.FC<{ tone?: TagTone; children: React.ReactNode }> = ({ tone = 'info', children }) => (
  <span
    className={Cx.join(
      'inline-flex items-center rounded-full px-2 py-0.5 font-mono text-[10px] tracking-[0.08em]',
      tone === 'info' ? 'bg-blue-bg text-blue uppercase' : 'bg-ground text-muted text-[11px] tracking-normal',
    )}
  >
    {children}
  </span>
);
