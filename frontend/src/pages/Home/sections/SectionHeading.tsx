import type React from 'react';
import { Kicker } from '@/components/Card';

/** 营销页每一节的开头（设计稿 UX 规范：kicker + 标题 + 一句导语）。 */
const SectionHeading: React.FC<{ kicker: string; title: string; lead?: string; tone?: 'brand' | 'muted' }> = ({ kicker, title, lead }) => (
  <div className="flex max-w-[640px] flex-col gap-2.5">
    <Kicker>{kicker}</Kicker>
    <h2 className="m-0 font-display text-[34px] font-bold tracking-[-0.02em] text-ink">{title}</h2>
    {lead ? <p className="m-0 text-base leading-relaxed">{lead}</p> : null}
  </div>
);

export default SectionHeading;
