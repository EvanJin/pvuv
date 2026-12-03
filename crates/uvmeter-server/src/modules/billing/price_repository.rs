use std::collections::HashMap;

use anyhow::Context;
use sea_orm::sea_query::OnConflict;
use sea_orm::{ActiveValue, ColumnTrait, DatabaseConnection, EntityTrait, QueryFilter};
use uvmeter_infra::snowflake::SnowflakeGenerator;

use crate::entity::audit::{AuditedEntity, DbClock};
use crate::entity::t_prices;

/// 价格 → Waffo 商品的对照（`t_prices`）。
#[derive(Debug, Clone)]
pub struct PriceRepository {
    db: DatabaseConnection,
    ids: SnowflakeGenerator,
}

impl PriceRepository {
    pub fn new(db: DatabaseConnection, ids: SnowflakeGenerator) -> Self {
        Self { db, ids }
    }

    /// 这个价格在 Waffo 上的商品 id；没建过为 `None`（不能结账）。
    pub async fn product_of(&self, price_code: &str) -> anyhow::Result<Option<String>> {
        let row = t_prices::Entity::find()
            .filter(t_prices::Column::PriceCode.eq(price_code))
            .filter(t_prices::Entity::alive())
            .one(&self.db)
            .await
            .with_context(|| format!("find product of price {price_code}"))?;
        Ok(row.map(|row| row.external_product_id))
    }

    /// 全部对照（价格代码 → 商品 id）。
    pub async fn all(&self) -> anyhow::Result<HashMap<String, String>> {
        let rows = t_prices::Entity::find()
            .filter(t_prices::Entity::alive())
            .all(&self.db)
            .await
            .context("list prices")?;
        Ok(rows
            .into_iter()
            .map(|row| (row.price_code, row.external_product_id))
            .collect())
    }

    /// 写入或改写一个价格的商品 id（商品目录 CLI 用）。
    pub async fn upsert(&self, price_code: &str, product_id: &str) -> anyhow::Result<()> {
        let row = t_prices::ActiveModel {
            id: ActiveValue::Set(self.ids.next_id()),
            price_code: ActiveValue::Set(price_code.to_owned()),
            external_product_id: ActiveValue::Set(product_id.to_owned()),
            ..Default::default()
        };
        let on_conflict = OnConflict::column(t_prices::Column::PriceCode)
            .update_column(t_prices::Column::ExternalProductId)
            .value(t_prices::Column::UpdatedAt, DbClock::now_ms())
            .to_owned();
        t_prices::Entity::insert(row)
            .on_conflict(on_conflict)
            .exec(&self.db)
            .await
            .with_context(|| format!("upsert price {price_code}"))?;
        Ok(())
    }
}
