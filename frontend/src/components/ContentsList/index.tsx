import type React from 'react';
import { Kicker } from '@/components/Card';

/**
 * 页内目录（设计稿 KitV2 05 · Contents list，Flow v2 新原子）：等宽小标题 + 一列左边线链接，安装指南与条款 / 隐私共用。
 * 链接是普通的 `#id` 锚点：预渲染的 HTML 不靠 JS 就能跳；页头吸顶的 scroll-margin 由 `PublicLayout` 统一给。
 *
 * @param title 小标题（ON THIS PAGE / CONTENTS）
 * @param items 每项的锚点 id 与文字
 */
export const ContentsList: React.FC<{ title: string; items: ReadonlyArray<{ id: string; label: string }> }> = ({ title, items }) => (
  <div className="flex flex-col gap-0.5 text-[13px]">
    <span className="pb-2">
      <Kicker tone="muted">{title}</Kicker>
    </span>
    {items.map((item) => (
      <a key={item.id} href={`#${item.id}`} className="border-l-2 border-line px-3 py-1.5 text-body no-underline hover:text-ink">
        {item.label}
      </a>
    ))}
  </div>
);
