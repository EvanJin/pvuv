import type React from 'react';
import { Card } from '@/components/Card';

/** 指标卡（设计稿 04 · tiles）：标签 · 大数字 · 一句口径说明。 */
export const StatTile: React.FC<{ label: string; value: string; note: string }> = ({ label, value, note }) => (
  <Card className="flex flex-col gap-1.5 p-[18px]">
    <span className="text-[13px] text-muted">{label}</span>
    <span className="font-display text-[28px] font-bold tracking-[-0.02em] text-ink">{value}</span>
    <span className="text-xs text-muted">{note}</span>
  </Card>
);
