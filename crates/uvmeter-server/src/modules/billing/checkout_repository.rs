use anyhow::Context;
use sea_orm::{ActiveValue, ColumnTrait, ConnectionTrait, DatabaseConnection, EntityTrait, QueryFilter};

use crate::entity::audit::AuditedEntity;
use crate::entity::t_checkouts;
use crate::modules::billing::domain::{ChangeTiming, CheckoutMode, CheckoutStatus};

/// 结账表（`t_checkouts`）访问。单号由调用方先发好（建 Waffo 会话时就要用它当幂等键），所以这里不持有发号器。
#[derive(Debug, Clone)]
pub struct CheckoutRepository {
    db: DatabaseConnection,
}

/// 新建一单要的值。
#[derive(Debug, Clone)]
pub struct NewCheckout {
    pub id: i64,
    pub user_id: i64,
    pub price_code: String,
    pub mode: CheckoutMode,
    pub external_session_id: String,
    pub origin_subscription_id: Option<i64>,
    pub change_timing: Option<ChangeTiming>,
    pub expires_at: i64,
}

impl CheckoutRepository {
    pub fn new(db: DatabaseConnection) -> Self {
        Self { db }
    }

    pub async fn insert(&self, values: NewCheckout) -> anyhow::Result<()> {
        let row = t_checkouts::ActiveModel {
            id: ActiveValue::Set(values.id),
            user_id: ActiveValue::Set(values.user_id),
            price_code: ActiveValue::Set(values.price_code),
            mode: ActiveValue::Set(values.mode),
            status: ActiveValue::Set(CheckoutStatus::Open),
            external_session_id: ActiveValue::Set(Some(values.external_session_id)),
            origin_subscription_id: ActiveValue::Set(values.origin_subscription_id),
            change_timing: ActiveValue::Set(values.change_timing),
            expires_at: ActiveValue::Set(values.expires_at),
            ..Default::default()
        };
        t_checkouts::Entity::insert(row)
            .exec(&self.db)
            .await
            .with_context(|| format!("insert checkout {}", values.id))?;
        Ok(())
    }

    pub async fn find(&self, id: i64) -> anyhow::Result<Option<t_checkouts::Model>> {
        t_checkouts::Entity::find_by_id(id)
            .filter(t_checkouts::Entity::alive())
            .one(&self.db)
            .await
            .with_context(|| format!("find checkout {id}"))
    }

    /// 标记完成（付了款 / 确认了换方案）。已完成的不动，重投安全。
    pub async fn complete<C: ConnectionTrait>(
        &self,
        conn: &C,
        id: i64,
        order_id: Option<&str>,
        at_ms: i64,
    ) -> anyhow::Result<()> {
        let patch = t_checkouts::ActiveModel {
            status: ActiveValue::Set(CheckoutStatus::Completed),
            external_order_id: ActiveValue::Set(order_id.map(str::to_owned)),
            completed_at: ActiveValue::Set(Some(at_ms)),
            ..Default::default()
        };
        self.transition(conn, id, patch).await
    }

    /// 标记没成（换方案失败）。只动还开着的。
    pub async fn expire<C: ConnectionTrait>(&self, conn: &C, id: i64) -> anyhow::Result<()> {
        let patch = t_checkouts::ActiveModel {
            status: ActiveValue::Set(CheckoutStatus::Expired),
            ..Default::default()
        };
        self.transition(conn, id, patch).await
    }

    /// 只从 open 往外走：completed / expired 都是终态，乱序或重投的回调不会把它改回去。
    async fn transition<C: ConnectionTrait>(&self, conn: &C, id: i64, patch: t_checkouts::ActiveModel) -> anyhow::Result<()> {
        t_checkouts::Entity::touched(t_checkouts::Entity::update_many())
            .set(patch)
            .filter(t_checkouts::Column::Id.eq(id))
            .filter(t_checkouts::Column::Status.eq(CheckoutStatus::Open))
            .filter(t_checkouts::Entity::alive())
            .exec(conn)
            .await
            .with_context(|| format!("update checkout {id}"))?;
        Ok(())
    }
}
