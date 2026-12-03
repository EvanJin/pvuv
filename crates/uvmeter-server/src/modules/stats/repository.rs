use anyhow::Context;
use chrono::{DateTime, NaiveDate, Utc};
use sqlx::PgPool;

use crate::modules::stats::domain::{
    CrawlerUaRow, DailyPoint, NetworkCountRow, Overview, PageRow, QualityRow, SignalCountRow, SourceRow,
};

/// 看板查询。目前直接扫 `events`（按 site_id + event + ts 索引，月分区裁剪）；量上来后改读预聚合表，接口不变。
///
/// 口径：浏览量、访客、会话都只算 `verdict = 'clean'` 的 pageview；被排除的单独计数，供流量质量展示。
#[derive(Debug, Clone)]
pub struct StatsRepository {
    pool: PgPool,
}

impl StatsRepository {
    /// Top 列表的条数。
    const TOP_LIMIT: i64 = 20;
    /// 爬虫按 UA 分组时单列的 UA 数：够覆盖常见爬虫的各种变体，又不让一次查询拉回成千上万行。
    const CRAWLER_UA_LIMIT: i64 = 500;
    /// 「Networks」栏单列的网络数（与设计稿一致：5 个 + 其他）。
    const NETWORK_TOP: i64 = 5;

    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    pub async fn overview(&self, site_id: &str, since: DateTime<Utc>) -> anyhow::Result<Overview> {
        sqlx::query_as::<_, Overview>(
            "SELECT \
                count(*) FILTER (WHERE event = 'pageview' AND verdict = 'clean') AS pageviews, \
                count(DISTINCT visitor_id) FILTER (WHERE event = 'pageview' AND verdict = 'clean') AS visitors, \
                count(DISTINCT session_id) FILTER (WHERE event = 'pageview' AND verdict = 'clean') AS sessions, \
                avg(duration_ms) FILTER (WHERE event = 'page_leave' AND verdict = 'clean')::bigint AS avg_duration_ms, \
                count(*) FILTER (WHERE event = 'pageview' AND verdict <> 'clean') AS excluded_pageviews \
             FROM events \
             WHERE site_id = $1 AND event IN ('pageview', 'page_leave') AND ts >= $2",
        )
        .bind(site_id)
        .bind(since)
        .fetch_one(&self.pool)
        .await
        .with_context(|| format!("overview for {site_id}"))
    }

    /// 按 UTC 天聚合，没有数据的天补 0（前端画折线不用自己补洞）。
    pub async fn daily(&self, site_id: &str, from: NaiveDate, to: NaiveDate) -> anyhow::Result<Vec<DailyPoint>> {
        sqlx::query_as::<_, DailyPoint>(
            "WITH days AS ( \
                SELECT generate_series($2::date, $3::date, interval '1 day')::date AS date \
             ), agg AS ( \
                SELECT (ts AT TIME ZONE 'UTC')::date AS date, \
                       count(*) FILTER (WHERE verdict = 'clean') AS pageviews, \
                       count(DISTINCT visitor_id) FILTER (WHERE verdict = 'clean') AS visitors, \
                       count(*) FILTER (WHERE verdict <> 'clean') AS excluded_pageviews \
                FROM events \
                WHERE site_id = $1 AND event = 'pageview' \
                  AND ts >= $2::date::timestamptz AND ts < ($3::date + 1)::timestamptz \
                GROUP BY 1 \
             ) \
             SELECT d.date, coalesce(a.pageviews, 0) AS pageviews, coalesce(a.visitors, 0) AS visitors, \
                    coalesce(a.excluded_pageviews, 0) AS excluded_pageviews \
             FROM days d LEFT JOIN agg a USING (date) ORDER BY d.date",
        )
        .bind(site_id)
        .bind(from)
        .bind(to)
        .fetch_all(&self.pool)
        .await
        .with_context(|| format!("daily series for {site_id}"))
    }

    pub async fn top_pages(&self, site_id: &str, since: DateTime<Utc>) -> anyhow::Result<Vec<PageRow>> {
        sqlx::query_as::<_, PageRow>(
            "SELECT hostname, path, count(*) AS pageviews, count(DISTINCT visitor_id) AS visitors \
             FROM events \
             WHERE site_id = $1 AND event = 'pageview' AND verdict = 'clean' AND ts >= $2 \
             GROUP BY hostname, path ORDER BY pageviews DESC, path LIMIT $3",
        )
        .bind(site_id)
        .bind(since)
        .bind(Self::TOP_LIMIT)
        .fetch_all(&self.pool)
        .await
        .with_context(|| format!("top pages for {site_id}"))
    }

    /// 来源归类：utm_source 优先；否则取来源 URL 的主机（去掉 www.）；来源是本页主机（站内跳转）或缺失记为 `(direct)`。
    pub async fn top_sources(&self, site_id: &str, since: DateTime<Utc>) -> anyhow::Result<Vec<SourceRow>> {
        sqlx::query_as::<_, SourceRow>(
            "WITH src AS ( \
                SELECT visitor_id, hostname, utm_source, \
                       lower(substring(referrer FROM '^[a-zA-Z][a-zA-Z0-9+.-]*://([^/:?#]+)')) AS ref_host \
                FROM events \
                WHERE site_id = $1 AND event = 'pageview' AND verdict = 'clean' AND ts >= $2 \
             ) \
             SELECT CASE \
                      WHEN utm_source IS NOT NULL THEN utm_source \
                      WHEN ref_host IS NULL OR ref_host = hostname THEN '(direct)' \
                      ELSE regexp_replace(ref_host, '^www\\.', '') \
                    END AS source, \
                    count(*) AS pageviews, count(DISTINCT visitor_id) AS visitors \
             FROM src GROUP BY 1 ORDER BY pageviews DESC, source LIMIT $3",
        )
        .bind(site_id)
        .bind(since)
        .bind(Self::TOP_LIMIT)
        .fetch_all(&self.pool)
        .await
        .with_context(|| format!("top sources for {site_id}"))
    }

    /// 爬虫浏览量按 User-Agent 归并。名字在服务层用 `CrawlerCatalog` 认（名录是 Rust 代码，SQL 里没法复用）。
    ///
    /// 同一个爬虫会有很多 UA 变体（版本号、移动版），所以按 UA 分组的行数可能不少：只取前
    /// [`Self::CRAWLER_UA_LIMIT`] 个 UA，其余在 SQL 里并成 `user_agent = NULL` 的一行，总数不丢。
    pub async fn crawler_user_agents(&self, site_id: &str, since: DateTime<Utc>) -> anyhow::Result<Vec<CrawlerUaRow>> {
        sqlx::query_as::<_, CrawlerUaRow>(
            "WITH ua AS ( \
                SELECT user_agent, count(*) AS pageviews FROM events \
                WHERE site_id = $1 AND event = 'pageview' AND verdict = 'crawler' AND ts >= $2 \
                GROUP BY user_agent \
             ), ranked AS ( \
                SELECT user_agent, pageviews, row_number() OVER (ORDER BY pageviews DESC, user_agent) AS rn FROM ua \
             ) \
             SELECT CASE WHEN rn <= $3 THEN user_agent END AS user_agent, sum(pageviews)::bigint AS pageviews \
             FROM ranked GROUP BY 1",
        )
        .bind(site_id)
        .bind(since)
        .bind(Self::CRAWLER_UA_LIMIT)
        .fetch_all(&self.pool)
        .await
        .with_context(|| format!("crawler user agents for {site_id}"))
    }

    /// 每个信号位在 bot / suspect 浏览量里的命中次数。`bits` 由服务层从 `BotFlags` 取，SQL 里不写死位值。
    /// 只返回至少命中一次的位。
    pub async fn signal_counts(&self, site_id: &str, since: DateTime<Utc>, bits: &[i64]) -> anyhow::Result<Vec<SignalCountRow>> {
        sqlx::query_as::<_, SignalCountRow>(
            "SELECT f.bit, \
                    count(*) FILTER (WHERE e.verdict = 'bot') AS bot_pageviews, \
                    count(*) FILTER (WHERE e.verdict = 'suspect') AS suspect_pageviews \
             FROM events e CROSS JOIN unnest($3::int8[]) AS f(bit) \
             WHERE e.site_id = $1 AND e.event = 'pageview' AND e.ts >= $2 \
               AND e.verdict IN ('bot', 'suspect') AND (e.bot_flags & f.bit) <> 0 \
             GROUP BY f.bit",
        )
        .bind(site_id)
        .bind(since)
        .bind(bits)
        .fetch_all(&self.pool)
        .await
        .with_context(|| format!("signal counts for {site_id}"))
    }

    /// bot / suspect 浏览量按 ASN 归并，前 [`Self::NETWORK_TOP`] 个单列，其余并成 `is_other` 的一行。
    /// 爬虫不算在内：Googlebot 从 Google 的网络来是正常的，算进来只会把真正的 bot 挤下去。
    pub async fn network_counts(&self, site_id: &str, since: DateTime<Utc>) -> anyhow::Result<Vec<NetworkCountRow>> {
        sqlx::query_as::<_, NetworkCountRow>(
            "WITH agg AS ( \
                SELECT asn, max(as_organization) AS as_organization, \
                       count(*) FILTER (WHERE verdict = 'bot') AS bot_pageviews, \
                       count(*) FILTER (WHERE verdict = 'suspect') AS suspect_pageviews \
                FROM events \
                WHERE site_id = $1 AND event = 'pageview' AND verdict IN ('bot', 'suspect') AND ts >= $2 \
                GROUP BY asn \
             ), ranked AS ( \
                SELECT *, row_number() OVER (ORDER BY bot_pageviews + suspect_pageviews DESC, asn) AS rn FROM agg \
             ) \
             SELECT rn > $3 AS is_other, \
                    CASE WHEN rn <= $3 THEN asn END AS asn, \
                    CASE WHEN rn <= $3 THEN as_organization END AS as_organization, \
                    sum(bot_pageviews)::bigint AS bot_pageviews, sum(suspect_pageviews)::bigint AS suspect_pageviews \
             FROM ranked GROUP BY 1, 2, 3 \
             ORDER BY is_other, sum(bot_pageviews) + sum(suspect_pageviews) DESC",
        )
        .bind(site_id)
        .bind(since)
        .bind(Self::NETWORK_TOP)
        .fetch_all(&self.pool)
        .await
        .with_context(|| format!("network counts for {site_id}"))
    }

    pub async fn quality(&self, site_id: &str, since: DateTime<Utc>) -> anyhow::Result<Vec<QualityRow>> {
        sqlx::query_as::<_, QualityRow>(
            "SELECT verdict, count(*) AS pageviews FROM events \
             WHERE site_id = $1 AND event = 'pageview' AND ts >= $2 \
             GROUP BY verdict ORDER BY pageviews DESC",
        )
        .bind(site_id)
        .bind(since)
        .fetch_all(&self.pool)
        .await
        .with_context(|| format!("quality for {site_id}"))
    }
}
