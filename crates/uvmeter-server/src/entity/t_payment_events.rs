use sea_orm::entity::prelude::*;

use crate::entity::audit::AuditedEntity;

/// 支付回调流水（`t_payment_events`）：每条投递先登记、再处理、处理结果写回。
///
/// 不派生 `Eq`：`payload` 是 JSON，`serde_json::Value` 只实现了 `PartialEq`。
#[sea_orm::model]
#[derive(Clone, Debug, PartialEq, DeriveEntityModel)]
#[sea_orm(table_name = "t_payment_events")]
pub struct Model {
    #[sea_orm(primary_key, auto_increment = false)]
    pub id: i64,
    /// 去重键 `{eventType}:{eventId}`。
    #[sea_orm(unique)]
    pub delivery_id: String,
    pub event_type: String,
    pub external_order_id: Option<String>,
    /// 事件里带的用户 id（未核实，不建外键）。
    pub user_id: Option<i64>,
    /// Waffo 推来的原始事件。
    pub payload: Json,
    /// 处理完的时刻；为空 = 还没处理成。
    pub processed_at: Option<i64>,
    /// 处理过几次（首投与重投都算）。
    pub attempts: i32,
    /// 最近一次的错误；处理完但要人工核对的也写在这里。
    pub error: Option<String>,
    pub created_at: i64,
    pub updated_at: i64,
    pub deleted_at: i64,
}

impl ActiveModelBehavior for ActiveModel {}

impl AuditedEntity for Entity {
    fn updated_at() -> Column {
        Column::UpdatedAt
    }

    fn deleted_at() -> Column {
        Column::DeletedAt
    }
}
