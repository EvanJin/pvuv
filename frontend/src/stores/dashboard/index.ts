import { HttpClient } from '@uvmeter/http-client';
import { inject, injectable } from '@uvmeter/ioc';
import { makeAutoObservable, runInAction } from 'mobx';
import type { DailyPoint, ExclusionBreakdown, Overview, PageRow, QualityRow, SourceRow } from '@/repositories/stats/schema';
import { StatsRepository } from '@/repositories/stats/stats.repository';

/** 看板的一次完整数据（六个接口一起到齐才画，避免各块各自闪）。 */
export interface DashboardData {
  overview: Overview;
  daily: DailyPoint[];
  pages: PageRow[];
  sources: SourceRow[];
  quality: QualityRow[];
  /** 流量质量下方的三栏明细（爬虫名字 · 被判原因 · 来源网络）。 */
  breakdown: ExclusionBreakdown;
}

/** 看板的状态：设计稿 04（ready）· 04a（loading）· 04b（empty）· 04c（error）。 */
export type DashboardStatus = 'loading' | 'ready' | 'empty' | 'error';

/**
 * 04c 的两种原因，页面按它挑文案：`unreachable` = 传输层失败（http-client 的负数码：超时、断网，设计稿原文
 * 「didn't answer in time」说的就是它）；`server` = 服务器答了但报错，不能也说成「没及时响应」。
 */
export type DashboardFailure = 'unreachable' | 'server';

/**
 * 站点看板（设计稿 04）。页面级，有 `dispose`。
 *
 * 六个统计接口并发；任何一个失败就整体算「加载失败」并给重试（04c），而不是画半张看板 ——
 * 一半有数一半空白时人分不清是「没流量」还是「没加载出来」。
 * 「还没有数据」（04b）= 加载成功但这段时间里一条 pageview 都没有（含被排除的），新站点刚加上就是这样。
 */
@injectable()
export class DashboardStore {
  /** 可选的时间段（天）。后端上限 366。 */
  static readonly PERIODS = [7, 30, 90] as const;

  siteId: string | null = null;
  days = 7;
  status: DashboardStatus = 'loading';
  /** `status === 'error'` 时的原因。 */
  failure: DashboardFailure | null = null;
  data: DashboardData | null = null;
  /** 防止旧请求晚到覆盖新结果（快速切站点 / 切时间段时）。 */
  private ticket = 0;

  constructor(
    @inject(StatsRepository) private readonly repo: StatsRepository,
    @inject(HttpClient) private readonly http: HttpClient,
  ) {
    makeAutoObservable<DashboardStore, 'repo' | 'http' | 'ticket'>(
      this,
      { repo: false, http: false, ticket: false },
      { autoBind: true },
    );
  }

  async load(siteId: string, days = this.days): Promise<void> {
    const ticket = ++this.ticket;
    this.siteId = siteId;
    this.days = days;
    this.status = 'loading';
    this.failure = null;
    const [overview, daily, pages, sources, quality, breakdown] = await Promise.all([
      this.repo.overview(siteId, days),
      this.repo.daily(siteId, days),
      this.repo.pages(siteId, days),
      this.repo.sources(siteId, days),
      this.repo.quality(siteId, days),
      this.repo.breakdown(siteId, days),
    ]);
    if (ticket !== this.ticket) return;
    runInAction(() => {
      const ok = this.http;
      if (
        !ok.isOk(overview) ||
        !ok.isOk(daily) ||
        !ok.isOk(pages) ||
        !ok.isOk(sources) ||
        !ok.isOk(quality) ||
        !ok.isOk(breakdown)
      ) {
        this.status = 'error';
        // 任一是传输层失败就说「没响应」：那时其余接口多半也是同样原因，重试是对的出路
        const responses = [overview, daily, pages, sources, quality, breakdown];
        this.failure = responses.some((res) => res.code < 0) ? 'unreachable' : 'server';
        this.data = null;
        return;
      }
      this.data = {
        overview: overview.data,
        daily: daily.data,
        pages: pages.data,
        sources: sources.data,
        quality: quality.data,
        breakdown: breakdown.data,
      };
      this.status = DashboardStore.isEmpty(this.data) ? 'empty' : 'ready';
    });
  }

  setDays(days: number): void {
    if (this.siteId) void this.load(this.siteId, days);
  }

  retry(): void {
    if (this.siteId) void this.load(this.siteId, this.days);
  }

  dispose(): void {
    this.ticket++;
    this.siteId = null;
    this.status = 'loading';
    this.failure = null;
    this.data = null;
  }

  private static isEmpty(data: DashboardData): boolean {
    return data.quality.reduce((sum, row) => sum + row.pageviews, 0) === 0;
  }
}
