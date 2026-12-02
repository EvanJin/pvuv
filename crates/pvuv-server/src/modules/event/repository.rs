use anyhow::Context;
use sqlx::{PgPool, Postgres, QueryBuilder};

use crate::modules::event::event_row::EventRow;

/// 事件存储。抽成 trait 是为日后事件量上来后换 ClickHouse 留口子：届时只新增一个实现，
/// 消费循环与上层代码不动。
pub trait EventStore {
    /// 批量写入；已存在的 `(event_id, ts)` 静默跳过（消息重投时的幂等保证）。返回实际新增行数。
    async fn insert_batch(&self, rows: &[EventRow]) -> anyhow::Result<u64>;
}

/// PostgreSQL 实现。
#[derive(Debug, Clone)]
pub struct PgEventStore {
    pool: PgPool,
}

impl PgEventStore {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }
}

impl EventStore for PgEventStore {
    async fn insert_batch(&self, rows: &[EventRow]) -> anyhow::Result<u64> {
        if rows.is_empty() {
            return Ok(0);
        }
        // 单条 INSERT 多 VALUES：39 列 × 100 行 = 3900 个绑定参数，远低于 PG 的 65535 上限。
        let mut builder = QueryBuilder::<Postgres>::new(
            "INSERT INTO events (event_id, ts, site_id, event, visitor_id, session_id, user_id, \
             url, hostname, path, referrer, utm_source, utm_medium, utm_campaign, utm_term, utm_content, \
             click_id_type, click_id, country, region, city, timezone, asn, as_organization, colo, \
             http_protocol, tls_version, user_agent, ip_hash, ip_prefix_hash, screen_width, screen_height, \
             lang, duration_ms, props, bot_score, verdict, bot_flags, score_stage) ",
        );
        builder.push_values(rows, |mut b, row| {
            b.push_bind(&row.event_id)
                .push_bind(row.ts)
                .push_bind(&row.site_id)
                .push_bind(&row.event)
                .push_bind(&row.visitor_id)
                .push_bind(&row.session_id)
                .push_bind(&row.user_id)
                .push_bind(&row.url)
                .push_bind(&row.page.hostname)
                .push_bind(&row.page.path)
                .push_bind(&row.referrer)
                .push_bind(&row.page.utm_source)
                .push_bind(&row.page.utm_medium)
                .push_bind(&row.page.utm_campaign)
                .push_bind(&row.page.utm_term)
                .push_bind(&row.page.utm_content)
                .push_bind(&row.page.click_id_type)
                .push_bind(&row.page.click_id)
                .push_bind(&row.country)
                .push_bind(&row.region)
                .push_bind(&row.city)
                .push_bind(&row.timezone)
                .push_bind(row.asn)
                .push_bind(&row.as_organization)
                .push_bind(&row.colo)
                .push_bind(&row.http_protocol)
                .push_bind(&row.tls_version)
                .push_bind(&row.user_agent)
                .push_bind(&row.ip_hash)
                .push_bind(&row.ip_prefix_hash)
                .push_bind(row.screen_width)
                .push_bind(row.screen_height)
                .push_bind(&row.lang)
                .push_bind(row.duration_ms)
                .push_bind(&row.props)
                .push_bind(row.bot_score)
                .push_bind(row.verdict)
                .push_bind(row.bot_flags)
                .push_bind(row.score_stage);
        });
        builder.push(" ON CONFLICT (event_id, ts) DO NOTHING");
        let result = builder
            .build()
            .execute(&self.pool)
            .await
            .with_context(|| format!("insert {} events", rows.len()))?;
        Ok(result.rows_affected())
    }
}
