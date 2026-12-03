use sea_orm::entity::prelude::*;

use crate::entity::audit::AuditedEntity;
use crate::modules::billing::domain::{EndedReason, SubscriptionStatus};

/// 订阅（`t_subscriptions`）：一行对应 Waffo 上的一张订阅订单。换方案生效后渠道开新单，本地也是结束旧行、建新行。
///
/// 同一账号同时只有一行未终止（库里的部分唯一索引 `t_subscriptions_user_live_key`）；状态列用业务枚举
/// （SeaORM 官方的 `DeriveActiveEnum`，存小写文本），取值的含义见 [`SubscriptionStatus`]。
#[sea_orm::model]
#[derive(Clone, Debug, PartialEq, Eq, DeriveEntityModel)]
#[sea_orm(table_name = "t_subscriptions")]
pub struct Model {
    #[sea_orm(primary_key, auto_increment = false)]
    pub id: i64,
    pub user_id: i64,
    /// 正在用的价格（`PlanCatalog` 的价格代码）。
    pub price_code: String,
    pub status: SubscriptionStatus,
    pub ended_reason: Option<EndedReason>,
    /// 本期起止（Unix 毫秒）。Waffo 回调里只到日期（当天 UTC 零点）。
    pub current_period_start: i64,
    pub current_period_end: i64,
    /// 申请取消的时刻（不是终止时刻）。
    pub canceled_at: Option<i64>,
    /// Waffo 订阅订单号（`ORD_…`）。
    #[sea_orm(unique)]
    pub external_subscription_id: String,
    pub currency: Option<String>,
    /// 本期方案标价（Waffo 的展示字符串）。
    pub amount: Option<String>,
    /// 已确认、下个周期才生效的换方案：新价格、新订单号、生效时刻。
    pub pending_price_code: Option<String>,
    pub pending_external_subscription_id: Option<String>,
    pub pending_change_at: Option<i64>,
    /// 开通它的那次结账（渠道侧建的、对账补的没有）。
    pub checkout_id: Option<i64>,
    /// 最后一条已应用的生命周期事件的时刻：更早的事件乱序到达时跳过。
    pub last_event_at: Option<i64>,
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
