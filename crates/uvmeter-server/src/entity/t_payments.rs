use sea_orm::entity::prelude::*;

use crate::entity::audit::AuditedEntity;

/// 付款记录（`t_payments`，账单列表）。来自 `subscription.payment_succeeded`：首付、续费、补扣、换方案的差价。
/// 不与订阅建外键：扣款回调常比开通回调先到。
#[sea_orm::model]
#[derive(Clone, Debug, PartialEq, Eq, DeriveEntityModel)]
#[sea_orm(table_name = "t_payments")]
pub struct Model {
    #[sea_orm(primary_key, auto_increment = false)]
    pub id: i64,
    pub user_id: i64,
    /// Waffo 付款 id（`PAY_…`），回调重投时按它去重。
    #[sea_orm(unique)]
    pub external_payment_id: String,
    pub external_order_id: Option<String>,
    pub price_code: Option<String>,
    pub currency: String,
    /// 本次实扣（含税，Waffo 的展示字符串）。
    pub amount: String,
    pub tax_amount: Option<String>,
    pub payment_method: Option<String>,
    pub card_last4: Option<String>,
    pub paid_at: i64,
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
