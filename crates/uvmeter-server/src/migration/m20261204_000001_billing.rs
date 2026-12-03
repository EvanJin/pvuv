use sea_orm_migration::prelude::*;
use sea_orm_migration::schema::{
    big_integer, big_integer_null, integer, json_binary, text, text_null, text_uniq,
};

use crate::entity::audit::DbClock;

/// 订阅计费（2026-12-04，Phase 3 接 Waffo Pancake）：价格与渠道商品的对照、订阅、结账、回调流水、付款。
///
/// 业务规则照 meme 的 `docs/backend/payment-waffo.md` 移植，表结构按本仓规范重写（规范见初始迁移的文件头）：
/// - 套餐与价格本身写在代码里（`PlanCatalog`，与前端 `plan-catalog.ts` 同一组数字），库里只存「哪个价格对应 Waffo 哪个商品」；
///   meme 有 `t_plan` / `t_price` 两张表存全套目录，本仓只有四档、改价要连带改前端与条款，放代码里更不容易两边对不上。
/// - 只有一个渠道（Waffo），不设 `provider` 列；外部 id 都是 Waffo 的（`ORD_…` / `PROD_…` / `PAY_…`）。
/// - 状态类列存小写 snake_case 文本（与接口上的写法一致），不用 PG 枚举类型：加一个取值不必改类型。
/// - 时刻一律毫秒 BIGINT（与标准字段一致）；金额存 Waffo 给的展示字符串（`"9.00"`），不换算，账单照原样显示。
#[derive(DeriveMigrationName)]
pub struct Migration;

#[derive(DeriveIden)]
enum Common {
    Id,
    CreatedAt,
    UpdatedAt,
    DeletedAt,
}

#[derive(DeriveIden)]
enum TUsers {
    Table,
}

#[derive(DeriveIden)]
enum TPrices {
    Table,
    PriceCode,
    ExternalProductId,
}

#[derive(DeriveIden)]
enum TSubscriptions {
    Table,
    UserId,
    PriceCode,
    Status,
    EndedReason,
    CurrentPeriodStart,
    CurrentPeriodEnd,
    CanceledAt,
    ExternalSubscriptionId,
    Currency,
    Amount,
    PendingPriceCode,
    PendingExternalSubscriptionId,
    PendingChangeAt,
    CheckoutId,
    LastEventAt,
}

#[derive(DeriveIden)]
enum TCheckouts {
    Table,
    UserId,
    PriceCode,
    Mode,
    Status,
    ExternalSessionId,
    ExternalOrderId,
    OriginSubscriptionId,
    ChangeTiming,
    ExpiresAt,
    CompletedAt,
}

#[derive(DeriveIden)]
enum TPaymentEvents {
    Table,
    DeliveryId,
    EventType,
    ExternalOrderId,
    UserId,
    Payload,
    ProcessedAt,
    Attempts,
    Error,
}

#[derive(DeriveIden)]
enum TPayments {
    Table,
    UserId,
    ExternalPaymentId,
    ExternalOrderId,
    PriceCode,
    Currency,
    Amount,
    TaxAmount,
    PaymentMethod,
    CardLast4,
    PaidAt,
}

#[async_trait::async_trait]
impl MigrationTrait for Migration {
    async fn up(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        self.create_prices(manager).await?;
        self.create_subscriptions(manager).await?;
        self.create_checkouts(manager).await?;
        // 订阅 ↔ 结账互相引用：两张表都建好之后再补这条外键
        manager
            .create_foreign_key(
                ForeignKey::create()
                    .name("t_subscriptions_checkout_id_fkey")
                    .from(TSubscriptions::Table, TSubscriptions::CheckoutId)
                    .to(TCheckouts::Table, Common::Id)
                    .take(),
            )
            .await?;
        self.create_payment_events(manager).await?;
        self.create_payments(manager).await
    }
}

impl Migration {
    /// 价格 → Waffo 商品。由 `uvmeter waffo-catalog --apply` 建商品后写入；没有这一行的价格不能结账。
    async fn create_prices(&self, manager: &SchemaManager<'_>) -> Result<(), DbErr> {
        let table = Table::create()
            .table(TPrices::Table)
            .col(big_integer(Common::Id).primary_key())
            // `starter_month` 这类价格代码（`PlanCatalog`），也写在 Waffo 商品的 metadata 里，回调按它认商品
            .col(text_uniq(TPrices::PriceCode))
            .col(text_uniq(TPrices::ExternalProductId))
            .take();
        manager.create_table(Self::with_audit_columns(table)).await
    }

    async fn create_subscriptions(&self, manager: &SchemaManager<'_>) -> Result<(), DbErr> {
        let table = Table::create()
            .table(TSubscriptions::Table)
            .col(big_integer(Common::Id).primary_key())
            .col(big_integer(TSubscriptions::UserId))
            .col(text(TSubscriptions::PriceCode))
            // active / past_due / canceling / ended
            .col(text(TSubscriptions::Status))
            // canceled / past_due / plan_changed / duplicate，只在 ended 时有
            .col(text_null(TSubscriptions::EndedReason))
            .col(big_integer(TSubscriptions::CurrentPeriodStart))
            .col(big_integer(TSubscriptions::CurrentPeriodEnd))
            .col(big_integer_null(TSubscriptions::CanceledAt))
            // Waffo 订阅订单号（ORD_…）；换方案生效后是新订单号、新的一行
            .col(text_uniq(TSubscriptions::ExternalSubscriptionId))
            .col(text_null(TSubscriptions::Currency))
            .col(text_null(TSubscriptions::Amount))
            // 已确认、下个周期才生效的换方案
            .col(text_null(TSubscriptions::PendingPriceCode))
            .col(text_null(TSubscriptions::PendingExternalSubscriptionId))
            .col(big_integer_null(TSubscriptions::PendingChangeAt))
            .col(big_integer_null(TSubscriptions::CheckoutId))
            // 最后一条已应用的生命周期事件的时刻：更早的事件乱序到达时跳过
            .col(big_integer_null(TSubscriptions::LastEventAt))
            .foreign_key(
                ForeignKey::create()
                    .name("t_subscriptions_user_id_fkey")
                    .from(TSubscriptions::Table, TSubscriptions::UserId)
                    .to(TUsers::Table, Common::Id),
            )
            .take();
        manager.create_table(Self::with_audit_columns(table)).await?;
        // 一个账号同时只有一份未终止的订阅：重复付款（两个标签页各付一次）在这里撞上，回调据此在渠道取消新单
        manager
            .create_index(
                Index::create()
                    .name("t_subscriptions_user_live_key")
                    .table(TSubscriptions::Table)
                    .col(TSubscriptions::UserId)
                    .unique()
                    .and_where(Expr::col(TSubscriptions::Status).ne("ended"))
                    .and_where(Expr::col(Common::DeletedAt).eq(0))
                    .take(),
            )
            .await?;
        manager
            .create_index(
                Index::create()
                    .name("t_subscriptions_user_idx")
                    .table(TSubscriptions::Table)
                    .col(TSubscriptions::UserId)
                    .take(),
            )
            .await
    }

    async fn create_checkouts(&self, manager: &SchemaManager<'_>) -> Result<(), DbErr> {
        let table = Table::create()
            .table(TCheckouts::Table)
            // 本站结账单号：作为 Waffo 的 orderMerchantExternalId 与幂等键，回调按它找回这一单
            .col(big_integer(Common::Id).primary_key())
            .col(big_integer(TCheckouts::UserId))
            .col(text(TCheckouts::PriceCode))
            // subscribe / plan_change
            .col(text(TCheckouts::Mode))
            // open / completed / expired
            .col(text(TCheckouts::Status))
            .col(text_null(TCheckouts::ExternalSessionId))
            .col(text_null(TCheckouts::ExternalOrderId))
            .col(big_integer_null(TCheckouts::OriginSubscriptionId))
            // immediate / next_period，只在 plan_change 时有
            .col(text_null(TCheckouts::ChangeTiming))
            .col(big_integer(TCheckouts::ExpiresAt))
            .col(big_integer_null(TCheckouts::CompletedAt))
            .foreign_key(
                ForeignKey::create()
                    .name("t_checkouts_user_id_fkey")
                    .from(TCheckouts::Table, TCheckouts::UserId)
                    .to(TUsers::Table, Common::Id),
            )
            .foreign_key(
                ForeignKey::create()
                    .name("t_checkouts_origin_subscription_id_fkey")
                    .from(TCheckouts::Table, TCheckouts::OriginSubscriptionId)
                    .to(TSubscriptions::Table, Common::Id),
            )
            .take();
        manager.create_table(Self::with_audit_columns(table)).await?;
        manager
            .create_index(
                Index::create()
                    .name("t_checkouts_user_idx")
                    .table(TCheckouts::Table)
                    .col(TCheckouts::UserId)
                    .take(),
            )
            .await
    }

    /// 回调流水：每条投递先登记（去重键唯一）再处理，处理结果写回。
    async fn create_payment_events(&self, manager: &SchemaManager<'_>) -> Result<(), DbErr> {
        let table = Table::create()
            .table(TPaymentEvents::Table)
            .col(big_integer(Common::Id).primary_key())
            // `{eventType}:{eventId}`（Waffo 文档的去重键）
            .col(text_uniq(TPaymentEvents::DeliveryId))
            .col(text(TPaymentEvents::EventType))
            .col(text_null(TPaymentEvents::ExternalOrderId))
            // 事件里带的用户 id 未经核实（可能是别的环境、或已不存在的账号），不建外键：流水必须能先落下来
            .col(big_integer_null(TPaymentEvents::UserId))
            .col(json_binary(TPaymentEvents::Payload))
            // 处理完的时刻；为空 = 还没处理成（等 Waffo 重投）
            .col(big_integer_null(TPaymentEvents::ProcessedAt))
            .col(integer(TPaymentEvents::Attempts).default(0))
            // 最近一次的错误；处理完但需要人工核对的也记在这里
            .col(text_null(TPaymentEvents::Error))
            .take();
        manager.create_table(Self::with_audit_columns(table)).await
    }

    /// 付款记录（账单）。不与订阅建外键：扣款回调常比开通回调先到（meme / prow 实测）。
    async fn create_payments(&self, manager: &SchemaManager<'_>) -> Result<(), DbErr> {
        let table = Table::create()
            .table(TPayments::Table)
            .col(big_integer(Common::Id).primary_key())
            .col(big_integer(TPayments::UserId))
            .col(text_uniq(TPayments::ExternalPaymentId))
            .col(text_null(TPayments::ExternalOrderId))
            .col(text_null(TPayments::PriceCode))
            .col(text(TPayments::Currency))
            // 本次实扣（含税）；换方案按天折抵时与标价不同
            .col(text(TPayments::Amount))
            .col(text_null(TPayments::TaxAmount))
            .col(text_null(TPayments::PaymentMethod))
            .col(text_null(TPayments::CardLast4))
            .col(big_integer(TPayments::PaidAt))
            .foreign_key(
                ForeignKey::create()
                    .name("t_payments_user_id_fkey")
                    .from(TPayments::Table, TPayments::UserId)
                    .to(TUsers::Table, Common::Id),
            )
            .take();
        manager.create_table(Self::with_audit_columns(table)).await?;
        manager
            .create_index(
                Index::create()
                    .name("t_payments_user_paid_idx")
                    .table(TPayments::Table)
                    .col(TPayments::UserId)
                    .col(TPayments::PaidAt)
                    .take(),
            )
            .await
    }

    /// 同初始迁移的 `with_audit_columns`。不跨迁移复用：已发布的迁移是快照，各自带一份，改一处不会改到另一份的结果。
    fn with_audit_columns(mut table: TableCreateStatement) -> TableCreateStatement {
        table
            .col(big_integer(Common::CreatedAt).default(DbClock::now_ms()))
            .col(big_integer(Common::UpdatedAt).default(DbClock::now_ms()))
            .col(big_integer(Common::DeletedAt).default(0))
            .take()
    }
}
