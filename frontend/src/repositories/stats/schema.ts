import { z } from 'zod';

/** 看板接口的响应形状（snake_case，与 `crates/pvuv-server/src/modules/stats/domain.rs` 一一对应）。 */
export const OverviewSchema = z.object({
  pageviews: z.number(),
  visitors: z.number(),
  sessions: z.number(),
  avg_duration_ms: z.number().nullable(),
  excluded_pageviews: z.number(),
});
export type Overview = z.infer<typeof OverviewSchema>;

export const DailyPointSchema = z.object({
  date: z.string(),
  pageviews: z.number(),
  visitors: z.number(),
  excluded_pageviews: z.number(),
});
export type DailyPoint = z.infer<typeof DailyPointSchema>;

export const PageRowSchema = z.object({
  hostname: z.string(),
  path: z.string(),
  pageviews: z.number(),
  visitors: z.number(),
});
export type PageRow = z.infer<typeof PageRowSchema>;

export const SourceRowSchema = z.object({
  source: z.string(),
  pageviews: z.number(),
  visitors: z.number(),
});
export type SourceRow = z.infer<typeof SourceRowSchema>;

/** 判定取值：与 `pvuv-core` 的 `Verdict`（snake_case 序列化）一致。 */
export const VerdictSchema = z.enum(['clean', 'suspect', 'bot', 'crawler']);
export type Verdict = z.infer<typeof VerdictSchema>;

export const QualityRowSchema = z.object({
  verdict: VerdictSchema,
  pageviews: z.number(),
});
export type QualityRow = z.infer<typeof QualityRowSchema>;
