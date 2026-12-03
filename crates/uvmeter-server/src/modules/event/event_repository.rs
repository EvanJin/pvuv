use anyhow::Context;
use sea_orm::{ActiveValue, DatabaseConnection, EntityTrait, TryInsertResult};
use uvmeter_infra::snowflake::SnowflakeGenerator;

use crate::entity::t_events;
use crate::modules::event::event_row::EventRow;

/// 事件存储。抽成 trait 是为日后事件量上来后换 ClickHouse 留口子：届时只新增一个实现，
/// 消费循环与上层代码不动。
pub trait EventStore {
    /// 批量写入；已存在的 `(event_id, ts)` 静默跳过（消息重投时的幂等保证）。返回实际新增行数。
    async fn insert_batch(&self, rows: &[EventRow]) -> anyhow::Result<u64>;
}

/// PostgreSQL 实现（`t_events`）。
#[derive(Debug, Clone)]
pub struct PgEventStore {
    db: DatabaseConnection,
    ids: SnowflakeGenerator,
}

impl PgEventStore {
    pub fn new(db: DatabaseConnection, ids: SnowflakeGenerator) -> Self {
        Self { db, ids }
    }

    /// 落库行 → 待插入的表行。`created_at` / `updated_at` / `deleted_at` 不设，走库里的默认值。
    fn active_model(&self, row: &EventRow) -> t_events::ActiveModel {
        t_events::ActiveModel {
            id: ActiveValue::Set(self.ids.next_id()),
            ts: ActiveValue::Set(row.ts),
            event_id: ActiveValue::Set(row.event_id.clone()),
            site_id: ActiveValue::Set(row.site_id.clone()),
            event: ActiveValue::Set(row.event.clone()),
            visitor_id: ActiveValue::Set(row.visitor_id.clone()),
            session_id: ActiveValue::Set(row.session_id.clone()),
            user_id: ActiveValue::Set(row.user_id.clone()),
            url: ActiveValue::Set(row.url.clone()),
            hostname: ActiveValue::Set(row.page.hostname.clone()),
            path: ActiveValue::Set(row.page.path.clone()),
            referrer: ActiveValue::Set(row.referrer.clone()),
            utm_source: ActiveValue::Set(row.page.utm_source.clone()),
            utm_medium: ActiveValue::Set(row.page.utm_medium.clone()),
            utm_campaign: ActiveValue::Set(row.page.utm_campaign.clone()),
            utm_term: ActiveValue::Set(row.page.utm_term.clone()),
            utm_content: ActiveValue::Set(row.page.utm_content.clone()),
            click_id_type: ActiveValue::Set(row.page.click_id_type.clone()),
            click_id: ActiveValue::Set(row.page.click_id.clone()),
            country: ActiveValue::Set(row.country.clone()),
            region: ActiveValue::Set(row.region.clone()),
            city: ActiveValue::Set(row.city.clone()),
            timezone: ActiveValue::Set(row.timezone.clone()),
            asn: ActiveValue::Set(row.asn),
            as_organization: ActiveValue::Set(row.as_organization.clone()),
            colo: ActiveValue::Set(row.colo.clone()),
            http_protocol: ActiveValue::Set(row.http_protocol.clone()),
            tls_version: ActiveValue::Set(row.tls_version.clone()),
            user_agent: ActiveValue::Set(row.user_agent.clone()),
            ip_hash: ActiveValue::Set(row.ip_hash.clone()),
            ip_prefix_hash: ActiveValue::Set(row.ip_prefix_hash.clone()),
            screen_width: ActiveValue::Set(row.screen_width),
            screen_height: ActiveValue::Set(row.screen_height),
            lang: ActiveValue::Set(row.lang.clone()),
            duration_ms: ActiveValue::Set(row.duration_ms),
            props: ActiveValue::Set(row.props.clone()),
            bot_score: ActiveValue::Set(row.bot_score),
            verdict: ActiveValue::Set(row.verdict.to_owned()),
            bot_flags: ActiveValue::Set(row.bot_flags),
            score_stage: ActiveValue::Set(row.score_stage.to_owned()),
            ..Default::default()
        }
    }
}

impl EventStore for PgEventStore {
    async fn insert_batch(&self, rows: &[EventRow]) -> anyhow::Result<u64> {
        if rows.is_empty() {
            return Ok(0);
        }
        // 单条 INSERT 多 VALUES：40 列 × 100 行 = 4000 个绑定参数，远低于 PG 的 65535 上限。
        // 冲突目标是 (event_id, ts) 而不是主键：雪花 id 每次重投都是新的，去重只能靠消息 ID。
        let result = t_events::Entity::insert_many(rows.iter().map(|row| self.active_model(row)))
            .on_conflict_do_nothing_on([t_events::Column::EventId, t_events::Column::Ts])
            .exec_without_returning(&self.db)
            .await
            .with_context(|| format!("insert {} events", rows.len()))?;
        // 整批都是重投时 SeaORM 报 Conflicted（0 行），与空批一样算新增 0
        Ok(match result {
            TryInsertResult::Inserted(count) => count,
            TryInsertResult::Empty | TryInsertResult::Conflicted => 0,
        })
    }
}
