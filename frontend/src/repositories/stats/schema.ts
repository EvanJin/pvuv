import { z } from 'zod';

/** 看板接口的响应形状（snake_case，与 `crates/uvmeter-server/src/modules/stats/domain.rs` 一一对应）。 */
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

/** 判定取值：与 `uvmeter-core` 的 `Verdict`（snake_case 序列化）一致。 */
export const VerdictSchema = z.enum(['clean', 'suspect', 'bot', 'crawler']);
export type Verdict = z.infer<typeof VerdictSchema>;

export const QualityRowSchema = z.object({
  verdict: VerdictSchema,
  pageviews: z.number(),
});
export type QualityRow = z.infer<typeof QualityRowSchema>;

/** 一个爬虫的浏览量；`name` 为 null = 其他爬虫（名录里没有的或名次之外的）。 */
export const CrawlerRowSchema = z.object({
  name: z.string().nullable(),
  operator: z.string().nullable(),
  pageviews: z.number(),
});
export type CrawlerRow = z.infer<typeof CrawlerRowSchema>;

/** 一个信号在 bot / suspect 浏览量里的命中次数；`signal` 是 `BotFlags` 位名的小写。 */
export const SignalRowSchema = z.object({
  signal: z.string(),
  hard: z.boolean(),
  bot_pageviews: z.number(),
  suspect_pageviews: z.number(),
});
export type SignalRow = z.infer<typeof SignalRowSchema>;

/** 一个来源网络的 bot / suspect 浏览量；`is_other` = 名次之外归并的一行。 */
export const NetworkRowSchema = z.object({
  is_other: z.boolean(),
  asn: z.number().nullable(),
  as_organization: z.string().nullable(),
  datacenter: z.boolean(),
  bot_pageviews: z.number(),
  suspect_pageviews: z.number(),
});
export type NetworkRow = z.infer<typeof NetworkRowSchema>;

/** 被排除流量的明细（`GET /sites/{site_id}/stats/breakdown`）。 */
export const ExclusionBreakdownSchema = z.object({
  crawlers: z.array(CrawlerRowSchema),
  signals: z.array(SignalRowSchema),
  networks: z.array(NetworkRowSchema),
});
export type ExclusionBreakdown = z.infer<typeof ExclusionBreakdownSchema>;
