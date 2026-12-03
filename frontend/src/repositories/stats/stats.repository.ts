import { HttpClient, type HttpResponse } from '@uvmeter/http-client';
import { inject, injectable } from '@uvmeter/ioc';
import { z } from 'zod';
import { BaseRepository } from '@/repositories/base.repository';
import {
  type DailyPoint,
  DailyPointSchema,
  type ExclusionBreakdown,
  ExclusionBreakdownSchema,
  type Overview,
  OverviewSchema,
  type PageRow,
  PageRowSchema,
  type QualityRow,
  QualityRowSchema,
  type SourceRow,
  SourceRowSchema,
} from '@/repositories/stats/schema';

/** 看板接口的路径：`/sites/{site_id}/stats/{kind}`。 */
class StatsApi {
  static of(siteId: string, kind: 'overview' | 'daily' | 'pages' | 'sources' | 'quality' | 'breakdown'): string {
    return `/sites/${siteId}/stats/${kind}`;
  }
}

/** 看板接口调用层。查询参数统一 `period_days`（后端夹在 1–366）。 */
@injectable()
export class StatsRepository extends BaseRepository {
  constructor(@inject(HttpClient) http: HttpClient) {
    super(http);
  }

  overview(siteId: string, days: number): Promise<HttpResponse<Overview>> {
    return this.http.get(StatsApi.of(siteId, 'overview'), { params: { period_days: days }, schema: OverviewSchema });
  }

  daily(siteId: string, days: number): Promise<HttpResponse<DailyPoint[]>> {
    return this.http.get(StatsApi.of(siteId, 'daily'), { params: { period_days: days }, schema: z.array(DailyPointSchema) });
  }

  pages(siteId: string, days: number): Promise<HttpResponse<PageRow[]>> {
    return this.http.get(StatsApi.of(siteId, 'pages'), { params: { period_days: days }, schema: z.array(PageRowSchema) });
  }

  sources(siteId: string, days: number): Promise<HttpResponse<SourceRow[]>> {
    return this.http.get(StatsApi.of(siteId, 'sources'), { params: { period_days: days }, schema: z.array(SourceRowSchema) });
  }

  quality(siteId: string, days: number): Promise<HttpResponse<QualityRow[]>> {
    return this.http.get(StatsApi.of(siteId, 'quality'), { params: { period_days: days }, schema: z.array(QualityRowSchema) });
  }

  breakdown(siteId: string, days: number): Promise<HttpResponse<ExclusionBreakdown>> {
    return this.http.get(StatsApi.of(siteId, 'breakdown'), { params: { period_days: days }, schema: ExclusionBreakdownSchema });
  }
}
