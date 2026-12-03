use anyhow::Context;
use sea_orm::sea_query::OnConflict;
use sea_orm::{
    ActiveValue, ColumnTrait, ConnectionTrait, DatabaseConnection, DatabaseTransaction, EntityTrait, QueryFilter,
    QueryOrder, TransactionTrait, TryInsertResult,
};
use uvmeter_infra::snowflake::SnowflakeGenerator;

use crate::entity::audit::AuditedEntity;
use crate::entity::t_subscriptions;
use crate::modules::billing::domain::{EndedReason, SubscriptionStatus};

/// 订阅表（`t_subscriptions`）访问。写方法接受任意连接：开通、换方案在事务里连带改结账单。
#[derive(Debug, Clone)]
pub struct SubscriptionRepository {
    db: DatabaseConnection,
    ids: SnowflakeGenerator,
}

/// 新建一行订阅要的值。
#[derive(Debug, Clone)]
pub struct NewSubscription {
    pub user_id: i64,
    pub price_code: String,
    pub status: SubscriptionStatus,
    pub ended_reason: Option<EndedReason>,
    pub current_period_start: i64,
    pub current_period_end: i64,
    pub canceled_at: Option<i64>,
    pub external_subscription_id: String,
    pub currency: Option<String>,
    pub amount: Option<String>,
    pub checkout_id: Option<i64>,
    pub last_event_at: Option<i64>,
}

impl SubscriptionRepository {
    pub fn new(db: DatabaseConnection, ids: SnowflakeGenerator) -> Self {
        Self { db, ids }
    }

    pub async fn begin(&self) -> anyhow::Result<DatabaseTransaction> {
        self.db.begin().await.context("begin billing transaction")
    }

    pub async fn find(&self, id: i64) -> anyhow::Result<Option<t_subscriptions::Model>> {
        t_subscriptions::Entity::find_by_id(id)
            .filter(t_subscriptions::Entity::alive())
            .one(&self.db)
            .await
            .with_context(|| format!("find subscription {id}"))
    }

    /// 按 Waffo 订阅订单号找。
    pub async fn by_external(&self, order_id: &str) -> anyhow::Result<Option<t_subscriptions::Model>> {
        t_subscriptions::Entity::find()
            .filter(t_subscriptions::Column::ExternalSubscriptionId.eq(order_id))
            .filter(t_subscriptions::Entity::alive())
            .one(&self.db)
            .await
            .with_context(|| format!("find subscription by order {order_id}"))
    }

    /// 按「待生效换方案」的新订单号找旧订阅。
    pub async fn by_pending_external(&self, order_id: &str) -> anyhow::Result<Option<t_subscriptions::Model>> {
        t_subscriptions::Entity::find()
            .filter(t_subscriptions::Column::PendingExternalSubscriptionId.eq(order_id))
            .filter(t_subscriptions::Entity::alive())
            .one(&self.db)
            .await
            .with_context(|| format!("find subscription by pending order {order_id}"))
    }

    /// 用户此刻「占着坑」的订阅：未终止、且本期结束晚于 `cutoff_ms`（判据见 `SubscriptionPolicy`）。
    pub async fn current_of(&self, user_id: i64, cutoff_ms: i64) -> anyhow::Result<Option<t_subscriptions::Model>> {
        t_subscriptions::Entity::find()
            .filter(t_subscriptions::Column::UserId.eq(user_id))
            .filter(t_subscriptions::Column::Status.ne(SubscriptionStatus::Ended))
            .filter(t_subscriptions::Column::CurrentPeriodEnd.gt(cutoff_ms))
            .filter(t_subscriptions::Entity::alive())
            .order_by_desc(t_subscriptions::Column::CreatedAt)
            .one(&self.db)
            .await
            .with_context(|| format!("find current subscription of user {user_id}"))
    }

    /// 插入；撞上任何唯一约束（同一订单号的并发投递、用户已有另一份未终止的订阅）都返回 `None`，由调用方再查原因。
    ///
    /// 用无目标的 `ON CONFLICT DO NOTHING` 而不是插入失败后捕获唯一约束错误：PG 事务里一条语句出错，整个事务就作废了。
    pub async fn insert<C: ConnectionTrait>(
        &self,
        conn: &C,
        values: NewSubscription,
    ) -> anyhow::Result<Option<t_subscriptions::Model>> {
        let row = t_subscriptions::ActiveModel {
            id: ActiveValue::Set(self.ids.next_id()),
            user_id: ActiveValue::Set(values.user_id),
            price_code: ActiveValue::Set(values.price_code),
            status: ActiveValue::Set(values.status),
            ended_reason: ActiveValue::Set(values.ended_reason),
            current_period_start: ActiveValue::Set(values.current_period_start),
            current_period_end: ActiveValue::Set(values.current_period_end),
            canceled_at: ActiveValue::Set(values.canceled_at),
            external_subscription_id: ActiveValue::Set(values.external_subscription_id),
            currency: ActiveValue::Set(values.currency),
            amount: ActiveValue::Set(values.amount),
            checkout_id: ActiveValue::Set(values.checkout_id),
            last_event_at: ActiveValue::Set(values.last_event_at),
            ..Default::default()
        };
        let result = t_subscriptions::Entity::insert(row)
            .on_conflict(OnConflict::new().do_nothing().to_owned())
            .try_insert()
            .exec_with_returning(conn)
            .await
            .context("insert subscription")?;
        Ok(match result {
            TryInsertResult::Inserted(model) => Some(model),
            TryInsertResult::Empty | TryInsertResult::Conflicted => None,
        })
    }

    /// 改一行（只改 `patch` 里 `Set` 的列），顺带刷新 `updated_at`。
    pub async fn update<C: ConnectionTrait>(
        &self,
        conn: &C,
        id: i64,
        patch: t_subscriptions::ActiveModel,
    ) -> anyhow::Result<()> {
        t_subscriptions::Entity::touched(t_subscriptions::Entity::update_many())
            .set(patch)
            .filter(t_subscriptions::Column::Id.eq(id))
            .filter(t_subscriptions::Entity::alive())
            .exec(conn)
            .await
            .with_context(|| format!("update subscription {id}"))?;
        Ok(())
    }

    /// 事务外的单条更新（取消 / 恢复）。
    pub async fn patch(&self, id: i64, patch: t_subscriptions::ActiveModel) -> anyhow::Result<()> {
        self.update(&self.db, id, patch).await
    }

    /// 把用户名下本期早已结束、却一直没等来终止事件的订阅收尾（多半是回调丢了），腾出「一人一份未终止订阅」的唯一位，
    /// 否则新签开通会被当成重复付款。只动结束早于 `cutoff_ms` 的行（判据见 `SubscriptionPolicy::GATEWAY_STALE_MS`）。
    pub async fn end_stale<C: ConnectionTrait>(&self, conn: &C, user_id: i64, cutoff_ms: i64) -> anyhow::Result<u64> {
        let patch = t_subscriptions::ActiveModel {
            status: ActiveValue::Set(SubscriptionStatus::Ended),
            ended_reason: ActiveValue::Set(Some(EndedReason::Canceled)),
            ..Default::default()
        };
        let result = t_subscriptions::Entity::touched(t_subscriptions::Entity::update_many())
            .set(patch)
            .filter(t_subscriptions::Column::UserId.eq(user_id))
            .filter(t_subscriptions::Column::Status.ne(SubscriptionStatus::Ended))
            .filter(t_subscriptions::Column::CurrentPeriodEnd.lte(cutoff_ms))
            .filter(t_subscriptions::Entity::alive())
            .exec(conn)
            .await
            .with_context(|| format!("end stale subscriptions of user {user_id}"))?;
        Ok(result.rows_affected)
    }
}
