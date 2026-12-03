use sea_orm::entity::prelude::*;

use crate::entity::audit::AuditedEntity;
use crate::modules::billing::domain::{ChangeTiming, CheckoutMode, CheckoutStatus};

/// 结账（`t_checkouts`）：每次点「订阅 / 换方案」开一单，`id` 作为 Waffo 的商户订单号与幂等键，
/// 回调按它找回这一单；付完款回到前端带 `?checkout=<id>` 轮询结果。
#[sea_orm::model]
#[derive(Clone, Debug, PartialEq, Eq, DeriveEntityModel)]
#[sea_orm(table_name = "t_checkouts")]
pub struct Model {
    #[sea_orm(primary_key, auto_increment = false)]
    pub id: i64,
    pub user_id: i64,
    pub price_code: String,
    pub mode: CheckoutMode,
    /// 库里只写 open / completed；过了 `expires_at` 还是 open 的，读出来按 expired 算（不靠定时任务改）。
    pub status: CheckoutStatus,
    pub external_session_id: Option<String>,
    /// 付款后渠道开出的订单号。
    pub external_order_id: Option<String>,
    /// 换方案时被换掉的订阅（`t_subscriptions.id`）。
    pub origin_subscription_id: Option<i64>,
    pub change_timing: Option<ChangeTiming>,
    pub expires_at: i64,
    pub completed_at: Option<i64>,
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
