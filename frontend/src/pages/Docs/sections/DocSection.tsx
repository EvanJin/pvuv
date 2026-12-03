import type React from 'react';
import { Tag } from '@/components/Tag';

/**
 * 指南里的一节：问句形式的 H2（长尾词就放在这里）+ 正文。`soon` 在标题旁挂 SOON（还没有我们推荐的做法）。
 * 正文段落的字号行距在这里统一给（`[&>p]`），各节只写内容。
 */
const DocSection: React.FC<{ id: string; title: string; soon?: boolean; children: React.ReactNode }> = ({ id, title, soon, children }) => (
  <section id={id} className="flex flex-col gap-3.5 [&>p]:m-0 [&>p]:text-[15px] [&>p]:leading-[1.7]">
    <div className="flex flex-wrap items-center gap-2.5">
      <h2 className="m-0 font-display text-[26px] font-bold tracking-[-0.02em] text-ink">{title}</h2>
      {soon ? <Tag>Soon</Tag> : null}
    </div>
    {children}
  </section>
);

export default DocSection;
