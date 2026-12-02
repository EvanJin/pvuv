use anyhow::Context;
use chrono::{DateTime, Utc};
use sqlx::PgPool;

use crate::modules::stats::domain::OverviewCounts;

/// 统计查询。目前直接扫 `events`（按 site_id + event + ts 索引）；量上来后改读预聚合表，接口不变。
#[derive(Debug, Clone)]
pub struct StatsRepository {
    pool: PgPool,
}

impl StatsRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    pub async fn overview(&self, site_id: &str, since: DateTime<Utc>) -> anyhow::Result<OverviewCounts> {
        sqlx::query_as::<_, OverviewCounts>(
            "SELECT \
                count(*) FILTER (WHERE verdict = 'clean') AS pageviews, \
                count(DISTINCT visitor_id) FILTER (WHERE verdict = 'clean') AS visitors, \
                count(*) FILTER (WHERE verdict <> 'clean') AS excluded_pageviews \
             FROM events \
             WHERE site_id = $1 AND event = 'pageview' AND ts >= $2",
        )
        .bind(site_id)
        .bind(since)
        .fetch_one(&self.pool)
        .await
        .with_context(|| format!("query overview for {site_id}"))
    }
}
