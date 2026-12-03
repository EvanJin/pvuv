use serde_json::Value;

/// 一条回调落成本地状态时要做的事（照 meme 的 `PaymentAction`，去掉了本仓没有的加购 / 退款）。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PaymentAction {
    /// `subscription.activated`：新签开通。
    Activated,
    /// `subscription.renewed` / `subscription.recovered`：续费成功（含欠费后补扣成功）。
    Renewed,
    /// `subscription.past_due`：续费扣款失败，渠道在重试。
    PastDue,
    /// `subscription.canceling`：申请取消，本期照常用完。
    Canceling,
    /// `subscription.uncanceled`：撤销取消。
    Uncanceled,
    /// `subscription.canceled`：终止。
    Ended,
    /// `subscription.plan_changed`：换方案生效（落在新订单号上）。
    PlanChanged,
    /// `subscription.plan_change_scheduled`：换方案已确认、下个周期生效。
    PlanChangeScheduled,
    /// `subscription.plan_change_failed`：换方案没成（说的是那张开不起来的新单，不是用户的订阅）。
    PlanChangeFailed,
    /// `subscription.payment_succeeded`：一次扣款（首付、续费、补扣、换方案差价）。
    Paid,
    /// 其余事件（一次性订单、退款）：只记流水。退款目前在 Waffo 后台人工处理，账单上不显示。
    Ignored,
}

/// 一次扣款的明细。
#[derive(Debug, Clone)]
pub struct PaymentCharge {
    pub external_payment_id: String,
    pub currency: String,
    /// 本次实扣（含税）。
    pub amount: String,
    pub tax_amount: Option<String>,
    pub method: Option<String>,
    pub card_last4: Option<String>,
}

/// 渠道无关的回调事件（由 `WaffoGateway` 从 Waffo 事件翻译）。时刻都是 Unix 毫秒。
#[derive(Debug, Clone)]
pub struct PaymentEvent {
    /// 去重键 `{eventType}:{eventId}`。
    pub delivery_id: String,
    pub event_type: String,
    pub action: PaymentAction,
    /// 订单号：订阅事件上就是订阅订单号，换方案事件上是**新**订单号。
    pub external_order_id: Option<String>,
    /// 买家标识或订单 metadata 里的用户 id（本站自己传出去的；未核实）。
    pub user_id: Option<i64>,
    /// 本站结账单号。
    pub checkout_id: Option<i64>,
    /// 商品 metadata 的价格代码（换方案时比订单 metadata 准：订单 metadata 是结账那一刻写的）。
    pub price_code: Option<String>,
    pub occurred_at_ms: i64,
    pub period_start_ms: Option<i64>,
    pub period_end_ms: Option<i64>,
    pub canceled_at_ms: Option<i64>,
    pub charge: Option<PaymentCharge>,
    /// 换方案的生效时刻（`data.planChange.effectiveDate`）。
    pub change_effective_at_ms: Option<i64>,
    pub currency: Option<String>,
    /// 本期方案标价（`planPrice.total`，缺了退回已弃用的 `amount`）。
    pub amount: Option<String>,
    /// 原样的事件（存进流水）。
    pub payload: Value,
}
