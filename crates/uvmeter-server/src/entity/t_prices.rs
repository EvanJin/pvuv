use sea_orm::entity::prelude::*;

use crate::entity::audit::AuditedEntity;

/// 价格 → Waffo 商品（`t_prices`）。价格本身（档位、周期、金额）在 `PlanCatalog`，这里只记渠道商品 id，
/// 由 `uvmeter waffo-catalog --apply` 建好商品后写入。没有这一行的价格不能结账。
#[sea_orm::model]
#[derive(Clone, Debug, PartialEq, Eq, DeriveEntityModel)]
#[sea_orm(table_name = "t_prices")]
pub struct Model {
    #[sea_orm(primary_key, auto_increment = false)]
    pub id: i64,
    /// `starter_month` 这类价格代码，也写在 Waffo 商品的 metadata 里。
    #[sea_orm(unique)]
    pub price_code: String,
    /// Waffo 商品 id（`PROD_…`）。测试环境发布到正式环境后 id 不变。
    #[sea_orm(unique)]
    pub external_product_id: String,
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
