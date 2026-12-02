import type React from 'react';

export interface NoticeProps {
  title: string;
  /** 能做什么 + 数据怎么样了（设计稿 UX 规范：错误句式）。 */
  children?: React.ReactNode;
  /** 右侧的操作（如「Try again」）。 */
  action?: React.ReactNode;
}

/**
 * 就地错误提示条（设计稿 Kit 04 · Note）：红底 + 红色标题 + 正文。错误与需要用户处理的事用它，不用 toast。
 */
export const Notice: React.FC<NoticeProps> = ({ title, children, action }) => (
  <div role="alert" className="flex flex-wrap items-center justify-between gap-4 rounded-input bg-red-bg px-4 py-3">
    <div className="flex min-w-0 flex-col gap-1">
      <span className="text-sm font-semibold text-red">{title}</span>
      {children ? <span className="text-[13px] leading-relaxed text-body">{children}</span> : null}
    </div>
    {action}
  </div>
);
