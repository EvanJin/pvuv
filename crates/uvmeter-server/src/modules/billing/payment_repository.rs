use anyhow::Context;
use sea_orm::sea_query::{Expr, ExprTrait, OnConflict};
use sea_orm::{ActiveValue, ColumnTrait, DatabaseConnection, EntityTrait, QueryFilter, QueryOrder, QuerySelect};
use uvmeter_infra::snowflake::SnowflakeGenerator;

use crate::entity::audit::{AuditedEntity, DbClock};
use crate::entity::{t_payment_events, t_payments};
use crate::modules::billing::payment_event::{PaymentCharge, PaymentEvent};

/// 回调流水（`t_payment_events`）与付款记录（`t_payments`）。
#[derive(Debug, Clone)]
pub struct PaymentRepository {
    db: DatabaseConnection,
    ids: SnowflakeGenerator,
}

/// 登记一条投递的结果。
#[derive(Debug, Clone, Copy)]
pub struct EventClaim {
    pub id: i64,
    /// 之前已经处理完了（重复投递），直接应答成功。
    pub already_processed: bool,
}

impl PaymentRepository {
    pub fn new(db: DatabaseConnection, ids: SnowflakeGenerator) -> Self {
        Self { db, ids }
    }

    /// 登记投递（去重键唯一）。已登记过的：处理完了就报重复；还没处理成的（上次失败、Waffo 重投）照常再处理一次。
    /// 每次都给 `attempts` 加一，排查时看得出被重投了几次。
    pub async fn claim_event(&self, event: &PaymentEvent) -> anyhow::Result<EventClaim> {
        let row = t_payment_events::ActiveModel {
            id: ActiveValue::Set(self.ids.next_id()),
            delivery_id: ActiveValue::Set(event.delivery_id.clone()),
            event_type: ActiveValue::Set(event.event_type.clone()),
            external_order_id: ActiveValue::Set(event.external_order_id.clone()),
            user_id: ActiveValue::Set(event.user_id),
            payload: ActiveValue::Set(event.payload.clone()),
            attempts: ActiveValue::Set(1),
            ..Default::default()
        };
        let on_conflict = OnConflict::column(t_payment_events::Column::DeliveryId)
            .value(
                t_payment_events::Column::Attempts,
                Expr::col((t_payment_events::Entity, t_payment_events::Column::Attempts)).add(1),
            )
            .value(t_payment_events::Column::UpdatedAt, DbClock::now_ms())
            .to_owned();
        let row = t_payment_events::Entity::insert(row)
            .on_conflict(on_conflict)
            .exec_with_returning(&self.db)
            .await
            .with_context(|| format!("claim payment event {}", event.delivery_id))?;
        Ok(EventClaim {
            id: row.id,
            already_processed: row.processed_at.is_some(),
        })
    }

    /// 写回处理结果。`processed` 为 false 表示要等重投（错误也记下）；为 true 时 `error` 是「处理了但要人工核对」。
    pub async fn finish_event(
        &self,
        id: i64,
        user_id: Option<i64>,
        error: Option<String>,
        processed: bool,
    ) -> anyhow::Result<()> {
        let mut update = t_payment_events::Entity::touched(t_payment_events::Entity::update_many())
            .col_expr(t_payment_events::Column::Error, Expr::val(error))
            .filter(t_payment_events::Column::Id.eq(id));
        if let Some(user_id) = user_id {
            update = update.col_expr(t_payment_events::Column::UserId, Expr::val(user_id));
        }
        if processed {
            update = update.col_expr(t_payment_events::Column::ProcessedAt, DbClock::now_ms());
        }
        update
            .exec(&self.db)
            .await
            .with_context(|| format!("finish payment event {id}"))?;
        Ok(())
    }

    /// 记一笔付款；同一付款 id 已记过就跳过（重投安全）。
    pub async fn record_payment(
        &self,
        user_id: i64,
        event: &PaymentEvent,
        charge: &PaymentCharge,
    ) -> anyhow::Result<()> {
        let row = t_payments::ActiveModel {
            id: ActiveValue::Set(self.ids.next_id()),
            user_id: ActiveValue::Set(user_id),
            external_payment_id: ActiveValue::Set(charge.external_payment_id.clone()),
            external_order_id: ActiveValue::Set(event.external_order_id.clone()),
            price_code: ActiveValue::Set(event.price_code.clone()),
            currency: ActiveValue::Set(charge.currency.clone()),
            amount: ActiveValue::Set(charge.amount.clone()),
            tax_amount: ActiveValue::Set(charge.tax_amount.clone()),
            payment_method: ActiveValue::Set(charge.method.clone()),
            card_last4: ActiveValue::Set(charge.card_last4.clone()),
            paid_at: ActiveValue::Set(event.occurred_at_ms),
            ..Default::default()
        };
        // 「新记」与「重投跳过」都算成功，不区分
        t_payments::Entity::insert(row)
            .on_conflict_do_nothing_on([t_payments::Column::ExternalPaymentId])
            .exec(&self.db)
            .await
            .with_context(|| format!("record payment {}", charge.external_payment_id))?;
        Ok(())
    }

    /// 用户的付款记录，新的在前。
    pub async fn payments_of(&self, user_id: i64, limit: u64) -> anyhow::Result<Vec<t_payments::Model>> {
        t_payments::Entity::find()
            .filter(t_payments::Column::UserId.eq(user_id))
            .filter(t_payments::Entity::alive())
            .order_by_desc(t_payments::Column::PaidAt)
            .limit(limit)
            .all(&self.db)
            .await
            .with_context(|| format!("list payments of user {user_id}"))
    }
}
