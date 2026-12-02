use anyhow::Context;
use chrono::{DateTime, NaiveDate, Utc};
use sqlx::PgPool;

use crate::modules::stats::domain::{DailyPoint, Overview, PageRow, QualityRow, SourceRow};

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
