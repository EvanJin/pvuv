use chrono::{DateTime, Utc};
use sea_orm::entity::prelude::*;
use serde::{Deserialize, Serialize};
use uvmeter_infra::snowflake::SnowflakeId;

use crate::modules::billing::catalog::{BillingInterval, PlanCode};

// ─── 状态取值：库里与接口上同一套写法（小写 snake_case）────────────────────────────
// 用 SeaORM 官方的 `DeriveActiveEnum` 直接做列类型，库表与接口共用一份枚举，不在 repository 里手写字符串互转。

/// 订阅状态（照 meme：ACTIVE / PAST_DUE / CANCELING / ENDED）。
#[derive(Debug, Clone, Copy, PartialEq, Eq, EnumIter, DeriveActiveEnum, Serialize)]
#[sea_orm(rs_type = "String", db_type = "Text", rename_all = "snake_case")]
#[serde(rename_all = "snake_case")]
pub enum SubscriptionStatus {
    /// 正常，到期自动续费。
    Active,
    /// 续费扣款失败、Waffo 在重试：本期内仍给套餐（立刻断服会赶走可挽回的用户），重试结束仍失败会收到终止事件。
    PastDue,
    /// 已申请取消，本期照常用到结束。
    Canceling,
    /// 终止（终态，任何后来的事件都不会让它复活）。
    Ended,
}

/// 终止原因。
#[derive(Debug, Clone, Copy, PartialEq, Eq, EnumIter, DeriveActiveEnum, Serialize)]
#[sea_orm(rs_type = "String", db_type = "Text", rename_all = "snake_case")]
#[serde(rename_all = "snake_case")]
pub enum EndedReason {
    /// 用户取消后到期。
    Canceled,
    /// 扣款重试结束仍失败（2026-12-03 用户：「结束后，重回免费档」）。
    PastDue,
    /// 换方案生效，被新订单接替。
    PlanChanged,
    /// 用户已有另一份生效订阅时又付了一份：已在渠道取消，需人工退款。
    Duplicate,
}

/// 结账方式：由服务端按用户此刻的订阅决定，前端只说要哪个价格。
#[derive(Debug, Clone, Copy, PartialEq, Eq, EnumIter, DeriveActiveEnum, Serialize)]
#[sea_orm(rs_type = "String", db_type = "Text", rename_all = "snake_case")]
#[serde(rename_all = "snake_case")]
pub enum CheckoutMode {
    /// 还没有订阅：新签。
    Subscribe,
    /// 已有生效订阅：Waffo 的换方案模式。
    PlanChange,
}

/// 结账结果。
#[derive(Debug, Clone, Copy, PartialEq, Eq, EnumIter, DeriveActiveEnum, Serialize)]
#[sea_orm(rs_type = "String", db_type = "Text", rename_all = "snake_case")]
#[serde(rename_all = "snake_case")]
pub enum CheckoutStatus {
    Open,
    Completed,
    /// 会话过期没付，或换方案没成。
    Expired,
}

/// 换方案什么时候生效（规则在 `PlanChangePolicy`）。
#[derive(Debug, Clone, Copy, PartialEq, Eq, EnumIter, DeriveActiveEnum, Serialize)]
#[sea_orm(rs_type = "String", db_type = "Text", rename_all = "snake_case")]
#[serde(rename_all = "snake_case")]
pub enum ChangeTiming {
    Immediate,
    NextPeriod,
}

/// 换到某个价格会怎样（价格页 / Plan & usage 的按钮）。只在接口上出现。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum ChangeAction {
    /// 正是现在的价格。
    Current,
    /// 立即生效（按天折抵）。
    SwitchNow,
    /// 下个周期生效。
    SwitchAtRenewal,
    /// 已预约换到它。
    Scheduled,
    /// 现在不能换（取消中、欠费、已有待生效的变更、本期不到 1 小时结束、渠道没配）。
    Unavailable,
}

/// 换方案被拒的原因（Waffo 的硬约束，或本站规则）。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PlanChangeBlock {
    /// 已有一笔待生效的变更。
    ChangePending,
    /// 本期不到 1 小时就结束，渠道两种生效档位都不收。
    PeriodEnding,
    /// 订阅不是 active（取消中 / 欠费）。
    NotActive,
}

// ─── 接口（线上字段 snake_case）────────────────────────────────────────────────

/// `POST /api/billing/checkout` 请求体。
#[derive(Debug, Clone, Deserialize)]
pub struct CheckoutInput {
    /// `PlanCatalog` 的价格代码，如 `starter_month`。
    pub price_code: String,
}

/// `POST /api/billing/checkout` 响应：前端跳 `checkout_url`。链接带买家令牌，不进日志。
#[derive(Debug, Clone, Serialize)]
pub struct CheckoutCreated {
    pub checkout_id: SnowflakeId,
    pub checkout_url: String,
    pub mode: CheckoutMode,
    pub change_timing: Option<ChangeTiming>,
    pub expires_at: DateTime<Utc>,
}

/// `GET /api/billing/checkouts/{checkout_id}`：付完款回来轮询。
#[derive(Debug, Clone, Serialize)]
pub struct CheckoutView {
    pub checkout_id: SnowflakeId,
    pub mode: CheckoutMode,
    pub status: CheckoutStatus,
    pub price_code: String,
    pub completed_at: Option<DateTime<Utc>>,
}

/// `GET /api/billing/subscription`：现在的套餐、订阅、能换到哪。
#[derive(Debug, Clone, Serialize)]
pub struct BillingOverview {
    /// 此刻生效的套餐（没有生效订阅就是免费档）。
    pub plan: PlanView,
    /// 当前订阅（含欠费、取消中）；没有为 null。
    pub subscription: Option<SubscriptionView>,
    /// 有订阅时，每个付费价格换过去会怎样；没有订阅时为空（一切付费价格都是新签）。
    pub change_options: Vec<ChangeOption>,
    /// 此刻能买（配了 Waffo 且不在免费内测；为 false 时前端把订阅按钮置灰）。
    pub payable: bool,
    /// 免费内测中（`UVMETER_BILLING__FREE_BETA`）：`plan` 仍是账号真实的套餐，但它的量与站点数**不拦**，
    /// 前端据此显示内测说明而不是用量条与升级入口。
    pub free_beta: bool,
}

/// 套餐的量。
#[derive(Debug, Clone, Serialize)]
pub struct PlanView {
    pub plan_code: PlanCode,
    pub name: &'static str,
    /// 每月包含的真人（clean）pageview。
    pub pageviews: u64,
    pub sites: u32,
}

#[derive(Debug, Clone, Serialize)]
pub struct SubscriptionView {
    pub price_code: String,
    pub plan_code: PlanCode,
    pub interval: BillingInterval,
    pub status: SubscriptionStatus,
    pub current_period_start: DateTime<Utc>,
    pub current_period_end: DateTime<Utc>,
    pub canceled_at: Option<DateTime<Utc>>,
    pub currency: Option<String>,
    pub amount: Option<String>,
    pub pending_change: Option<PendingChangeView>,
}

/// 已确认、下个周期生效的换方案。
#[derive(Debug, Clone, Serialize)]
pub struct PendingChangeView {
    pub price_code: String,
    pub effective_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Clone, Serialize)]
pub struct ChangeOption {
    pub price_code: &'static str,
    pub action: ChangeAction,
}

/// `POST /api/billing/portal`：Waffo 客户门户（发票、付款方式）。链接带令牌，每次点击现签。
#[derive(Debug, Clone, Serialize)]
pub struct PortalView {
    pub portal_url: String,
}

/// `GET /api/billing/payments` 的一行。
#[derive(Debug, Clone, Serialize)]
pub struct PaymentView {
    /// Waffo 付款 id，与发票、客服沟通时用。
    pub payment_id: String,
    pub price_code: Option<String>,
    pub currency: String,
    pub amount: String,
    pub tax_amount: Option<String>,
    pub payment_method: Option<String>,
    pub card_last4: Option<String>,
    pub paid_at: DateTime<Utc>,
}

/// 毫秒时间戳 → 接口上的 ISO 时刻（与站点的 `created_at` 一致）。
pub struct Millis;

impl Millis {
    pub fn to_utc(ms: i64) -> DateTime<Utc> {
        DateTime::from_timestamp_millis(ms).unwrap_or_default()
    }
}
