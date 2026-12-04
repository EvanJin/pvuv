use crate::http::error::ApiError;
use crate::modules::billing::domain::PlanChangeBlock;

/// 计费域的业务错误。码 = 前三位 HTTP 语义 + 后两位序号，计费占 `3x`（auth、site 用了 0x），
/// 文案直接给用户看（英文，与界面一致）。
#[derive(Debug, Clone, Copy)]
pub enum BillingError {
    /// 价格代码不认识，或这个价格还没在 Waffo 建商品（`t_prices` 里没有）。
    PriceUnavailable,
    /// 已经是这个价格，或订阅在取消中 / 欠费（先恢复或等它结束；渠道也只给 active 的订阅换方案）。
    AlreadySubscribed,
    /// 换方案被拒（见 [`PlanChangeBlock`]）。
    PlanChangeBlocked(PlanChangeBlock),
    /// 恢复自动续费被渠道拒绝：不在取消中，或取消时有欠款、或因换方案进入的取消中（这两种永远不让恢复）。
    ResumeNotAllowed,
    /// 结账单不存在或不是你的（不区分，避免泄露别人的单号是否存在）。
    CheckoutNotFound,
    /// 没有可在线操作的订阅。
    SubscriptionNotFound,
    /// 调 Waffo 失败（网络、超时、渠道拒绝）：本地什么都没改，可以重试。细节只进日志。
    GatewayFailed,
    /// 服务端没配 Waffo。
    Unavailable,
    /// 免费内测期间不卖套餐（`UVMETER_BILLING__FREE_BETA`）。
    FreeBeta,
}

impl From<BillingError> for ApiError {
    fn from(err: BillingError) -> Self {
        match err {
            BillingError::PriceUnavailable => {
                ApiError::business(40031, "ERR_BILLING_PRICE_UNAVAILABLE", "This plan isn't available to buy right now.")
            }
            BillingError::AlreadySubscribed => ApiError::business(
                40931,
                "ERR_BILLING_ALREADY_SUBSCRIBED",
                "You're already on this plan, or your subscription is canceling or has a failed payment. Resume it or wait until it ends.",
            ),
            // 同一个码，原因放在文案里：前端只需要知道「这次换不了」，文案直接展示
            BillingError::PlanChangeBlocked(block) => ApiError::business(
                40932,
                "ERR_BILLING_PLAN_CHANGE_BLOCKED",
                BillingError::blocked_message(block),
            ),
            BillingError::ResumeNotAllowed => ApiError::business(
                40933,
                "ERR_BILLING_RESUME_NOT_ALLOWED",
                "This subscription can't be resumed. You can subscribe again after it ends.",
            ),
            BillingError::CheckoutNotFound => {
                ApiError::business(40431, "ERR_BILLING_CHECKOUT_NOT_FOUND", "Checkout not found.")
            }
            BillingError::SubscriptionNotFound => {
                ApiError::business(40432, "ERR_BILLING_SUBSCRIPTION_NOT_FOUND", "You don't have a subscription to manage.")
            }
            BillingError::GatewayFailed => ApiError::business(
                50231,
                "ERR_BILLING_GATEWAY",
                "The payment service didn't respond. Nothing was changed; please try again.",
            ),
            BillingError::Unavailable => {
                ApiError::business(50331, "ERR_BILLING_UNAVAILABLE", "Payments aren't available on this server.")
            }
            BillingError::FreeBeta => ApiError::business(
                40331,
                "ERR_BILLING_FREE_BETA",
                "Uvmeter is free while it's in beta, so there's nothing to buy yet.",
            ),
        }
    }
}

impl BillingError {
    fn blocked_message(block: PlanChangeBlock) -> &'static str {
        match block {
            PlanChangeBlock::ChangePending => {
                "You already have a plan change scheduled. Wait until it takes effect, or cancel it first."
            }
            PlanChangeBlock::PeriodEnding => "Your billing period ends within the hour. Try again once it renews.",
            PlanChangeBlock::NotActive => "Plans can only be changed on an active subscription.",
        }
    }
}
