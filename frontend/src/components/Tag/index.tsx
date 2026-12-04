import type React from 'react';
import { Cx } from '@/core/ui/cx';

export type TagTone = 'brand' | 'info' | 'neutral' | 'danger' | 'outline';

/** 各色调的类。 */
class TagTones {
  static readonly CLASSES: Readonly<Record<TagTone, string>> = {
    brand: 'bg-brand text-on-brand uppercase',
    info: 'bg-blue-bg text-blue uppercase',
    neutral: 'bg-ground text-muted text-[11px] tracking-normal',
    danger: 'border border-red-line text-red uppercase',
    outline: 'border border-field text-body uppercase',
  };
}

/**
 * 等宽小胶囊（设计稿 Kit 04 · Tag）：`brand` 是紫底白字的强调标记（设计稿 07 的 CURRENT PLAN、07d 的 FREE BETA），
 * `info` 给 SOON / SAMPLE DATA 这类说明，`neutral` 给站点 ID；
 * `danger`（ALWAYS BOT）与 `outline`（DATA CENTER）是看板明细行里的描边标记（设计稿 04，2026-12-03），
 * 描边而不填底，免得在数据行里抢过数字。
 */
export const Tag: React.FC<{ tone?: TagTone; children: React.ReactNode }> = ({ tone = 'info', children }) => (
  <span
    className={Cx.join(
      'inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 font-mono text-[10px] tracking-[0.08em]',
      TagTones.CLASSES[tone],
    )}
  >
    {children}
  </span>
);
