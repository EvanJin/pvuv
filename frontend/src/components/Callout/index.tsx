import type React from 'react';
import { Cx } from '@/core/ui/cx';

/** 提示块的色调：`info` 蓝底（还没做的 SOON 说明），`brand` 主色浅底（要读的提醒、空状态的出路）。 */
export type CalloutTone = 'info' | 'brand';

/** 各色调的底色与标题色。 */
class CalloutTones {
  static readonly BOX: Readonly<Record<CalloutTone, string>> = {
    info: 'bg-blue-bg',
    brand: 'bg-brand-bg',
  };
  static readonly TITLE: Readonly<Record<CalloutTone, string>> = {
    info: 'text-blue',
    brand: 'text-brand-soft',
  };
}

/**
 * 文档提示块（设计稿 KitV2 05 · Doc callout，Flow v2 新原子）：安装指南里的「SOON：看板还没有事件报表」「用内部 ID，别用邮箱」等。
 * 不是错误提示（那是 `Notice`，红色）；正文用 body 色，只有标题跟色调走。
 */
export const Callout: React.FC<{ tone?: CalloutTone; title?: React.ReactNode; className?: string; children: React.ReactNode }> = ({
  tone = 'brand',
  title,
  className,
  children,
}) => (
  <div className={Cx.join('flex flex-col gap-0.5 rounded-btn px-3.5 py-3 text-[13px] leading-relaxed', CalloutTones.BOX[tone], className)}>
    {title ? <span className={Cx.join('font-semibold', CalloutTones.TITLE[tone])}>{title}</span> : null}
    <div className="text-body">{children}</div>
  </div>
);
