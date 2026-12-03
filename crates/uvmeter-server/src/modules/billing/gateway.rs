use chrono::{DateTime, NaiveDate, Utc};
use serde_json::{Value, json};
use tracing::{error, warn};
use uvmeter_infra::waffo::WaffoConfig;
use uvmeter_infra::waffo::client::{WaffoCheckoutSession, WaffoClient, WaffoError, WaffoOrderStatus, WaffoSessionToken};
use uvmeter_infra::waffo::webhook::{VerifiedWebhook, WaffoWebhookData, WaffoWebhookVerifier, WebhookRejected};

use crate::modules::billing::catalog::Price;
use crate::modules::billing::domain::{ChangeTiming, PlanChangeBlock, SubscriptionStatus};
use crate::modules::billing::error::BillingError;
use crate::modules::billing::payment_event::{PaymentAction, PaymentCharge, PaymentEvent};

/// 本站计费与 Waffo 之间的适配层（照 meme 的 `WaffoPancakeGateway`）：把「给这个用户开这个价格的结账」翻译成 Waffo 请求，
/// 把 Waffo 回调翻译成 [`PaymentEvent`]。协议本身（签名、信封、验签）在 `uvmeter_infra::waffo`。
///
/// 买家标识（`buyerIdentity`）= 本站用户 id：恢复订阅、客户门户都按它签会话；回调里原样带回（`merchantProvidedBuyerIdentity`）。
#[derive(Debug, Clone)]
pub struct WaffoGateway {
    client: WaffoClient,
    verifier: WaffoWebhookVerifier,
}

/// 开一次结账要的事实。
#[derive(Debug, Clone)]
pub struct CheckoutArgs {
    pub checkout_id: i64,
    pub user_id: i64,
    pub buyer_email: String,
    pub price: Price,
    /// Waffo 商品 id（`t_prices`）。
    pub product_id: String,
    /// 付完款回到的本站页面（只有 https 才传给 Waffo，见 [`WaffoGateway::success_url`]）。
    pub success_url: String,
}

/// 渠道托管页（收银台 / 换方案确认页）。`url` 带买家令牌，不进日志。
#[derive(Debug, Clone)]
pub struct HostedSession {
    pub session_id: String,
    pub url: String,
    pub expires_at_ms: i64,
}

impl WaffoGateway {
    /// 结账会话 30 分钟有效（照 meme）。
    const CHECKOUT_TTL_SECONDS: i64 = 30 * 60;
    /// 恒为美元：Waffo 按买家本地货币自动显示并收换汇费，我们按美元结算。
    pub const CURRENCY: &'static str = "USD";
    /// 商品与订单 metadata 里的价格代码键（回调按它认商品）。
    pub const PRICE_CODE_KEY: &'static str = "price_code";
    const META_USER_ID: &'static str = "user_id";
    const META_CHECKOUT_ID: &'static str = "checkout_id";

    const ISSUE_TOKEN_PATH: &'static str = "/v1/actions/auth/issue-session-token";
    const CREATE_SESSION_PATH: &'static str = "/v1/actions/checkout/create-session";
    const CANCEL_PATH: &'static str = "/v1/actions/subscription-order/cancel-order";
    const REACTIVATE_PATH: &'static str = "/v1/actions/subscription-order/reactivate-order";

    pub fn new(config: &WaffoConfig) -> anyhow::Result<Self> {
        Ok(Self {
            client: WaffoClient::new(config)?,
            verifier: WaffoWebhookVerifier::new(&config.store_id, config.environment)?,
        })
    }

    /// 协议层客户端（商品目录 CLI 用）。
    pub fn client(&self) -> &WaffoClient {
        &self.client
    }

    /// 新签。签买家令牌与建会话并发（同 SDK 的 `checkout.authenticated.create`）；幂等键 = 结账单号，
    /// 同一次结账重试不会开出第二个会话。不传 `language`：收银台跟随买家浏览器。没有试用。
    pub async fn create_checkout(&self, args: &CheckoutArgs) -> Result<HostedSession, BillingError> {
        let token_body = json!({ "productId": args.product_id, "buyerIdentity": args.user_id.to_string() });
        let mut session_body = json!({
            "productId": args.product_id,
            "currency": Self::CURRENCY,
            "buyerEmail": args.buyer_email,
            "withTrial": false,
            "expiresInSeconds": Self::CHECKOUT_TTL_SECONDS,
            "orderMerchantExternalId": args.checkout_id.to_string(),
            "metadata": Self::metadata_of(args),
        });
        Self::attach_success_url(&mut session_body, &args.success_url);
        let idempotency_key = args.checkout_id.to_string();
        let (token, session) = tokio::join!(
            self.client
                .action::<_, WaffoSessionToken>(Self::ISSUE_TOKEN_PATH, &token_body, None),
            self.client.action::<_, WaffoCheckoutSession>(
                Self::CREATE_SESSION_PATH,
                &session_body,
                Some(&idempotency_key)
            ),
        );
        let token = token.map_err(|err| Self::failed("issue checkout token", &err))?;
        let session = session.map_err(|err| Self::failed("create checkout session", &err))?;
        self.hosted(session, &token.token)
    }

    /// 换方案（Waffo「换方案模式」= 同一个建会话接口带 `originOrderId`）。
    ///
    /// 渠道返回的确认页链接既不带买家凭证、也不带环境参数，裸开能看到对比页、确认那一步报「缺少授权信息」，
    /// 所以再按店铺签一张买家令牌拼到 fragment 上（meme 实测）。带 `buyerEmail`：文档说换方案时邮箱取自原订阅、传入无效，
    /// 但实测不传确认页不预填（meme 2026-10-19）。不传 `changeAmount`：立即生效照 Waffo 按天折抵，不覆盖。
    pub async fn create_plan_change(
        &self,
        args: &CheckoutArgs,
        origin_order_id: &str,
        timing: ChangeTiming,
    ) -> Result<HostedSession, BillingError> {
        let mut session_body = json!({
            "originOrderId": origin_order_id,
            "productId": args.product_id,
            "currency": Self::CURRENCY,
            "changeTiming": Self::timing_of(timing),
            "withTrial": false,
            "expiresInSeconds": Self::CHECKOUT_TTL_SECONDS,
            "orderMerchantExternalId": args.checkout_id.to_string(),
            "metadata": Self::metadata_of(args),
            "buyerEmail": args.buyer_email,
        });
        Self::attach_success_url(&mut session_body, &args.success_url);
        let idempotency_key = args.checkout_id.to_string();
        let session: WaffoCheckoutSession = self
            .client
            .action(Self::CREATE_SESSION_PATH, &session_body, Some(&idempotency_key))
            .await
            .map_err(|err| Self::plan_change_failed(&err))?;
        // 买家令牌 15 分钟滑动续期；买家点完立刻打开，够用（文档：跳转前再签，不要在建会话前就签好）
        let token = self.store_token(args.user_id, None).await?;
        self.hosted(session, &token.token)
    }

    /// 取消订阅：`active` → `canceling`（本期末终止）；`past_due` / `pending` → 直接 `canceled`。
    /// 已经取消过的回 400「current status: X」，不是失败，按 X 换算成本地状态返回（照 meme / prow）。
    pub async fn cancel(&self, order_id: &str) -> Result<SubscriptionStatus, BillingError> {
        let result: Result<WaffoOrderStatus, WaffoError> =
            self.client.action(Self::CANCEL_PATH, &json!({ "orderId": order_id }), None).await;
        match result {
            Ok(order) if order.status == "canceling" => Ok(SubscriptionStatus::Canceling),
            Ok(_) => Ok(SubscriptionStatus::Ended),
            Err(err) => Self::already_canceled(&err).ok_or_else(|| Self::failed("cancel subscription", &err)),
        }
    }

    /// 撤销取消只开放在买家侧：先按店铺签买家令牌，再以买家身份调用。渠道回 400 = 不让恢复。
    pub async fn resume(&self, order_id: &str, user_id: i64) -> Result<(), BillingError> {
        let token = self.store_token(user_id, None).await?;
        let result: Result<Value, WaffoError> = self
            .client
            .customer_action(&token.token, Self::REACTIVATE_PATH, &json!({ "orderId": order_id }))
            .await;
        match result {
            Ok(_) => Ok(()),
            Err(err) if err.rejection_status() == Some(400) => {
                warn!(error = %err, "waffo refused to reactivate subscription");
                Err(BillingError::ResumeNotAllowed)
            }
            Err(err) => Err(Self::failed("reactivate subscription", &err)),
        }
    }

    /// 客户门户链接（发票、付款方式；门户里的自助换方案由分组规则关掉）。每次点击现签、不缓存。
    pub async fn portal_url(&self, user_id: i64) -> Result<String, BillingError> {
        let token = self.store_token(user_id, Some("portal")).await?;
        let Some(portal_url) = token.portal_url.as_deref() else {
            error!("waffo issue-session-token (portal) returned no portalUrl");
            return Err(BillingError::GatewayFailed);
        };
        // 门户文档写「环境跟随 API Key」，但不带 ?test=true 时测试环境看不到订单与发票（meme 实测），照收银台一样补上
        self.client.hosted_url(portal_url, Some(&token.token)).map_err(|err| {
            error!(error = ?err, "build waffo portal url");
            BillingError::GatewayFailed
        })
    }

    /// 验签 + 翻译。
    pub fn verify_webhook(&self, header: Option<&str>, raw_body: &str, now_ms: i64) -> Result<PaymentEvent, WebhookRejected> {
        let verified = self.verifier.verify(header, raw_body, now_ms)?;
        Ok(Self::translate(verified, now_ms))
    }

    /// Waffo 事件 → [`PaymentEvent`]。
    fn translate(verified: VerifiedWebhook, now_ms: i64) -> PaymentEvent {
        let VerifiedWebhook { event, payload } = verified;
        let data = &event.data;
        let action = Self::action_of(&event.event_type);
        let occurred_at_ms = Self::millis_of(Some(&event.timestamp)).unwrap_or(now_ms);
        let meta = data.order_metadata.as_ref();
        let delivery_key = if event.event_id.is_empty() { &event.id } else { &event.event_id };
        PaymentEvent {
            // 去重键：Waffo 文档「使用 eventType + eventId 组合去重」；`id` 对多数事件与 eventId 相同，不能单独用（prow 实测）
            delivery_id: format!("{}:{delivery_key}", event.event_type),
            event_type: event.event_type.clone(),
            action,
            external_order_id: Some(data.order_id.clone()).filter(|id| !id.is_empty()),
            user_id: Self::id_of(data.merchant_provided_buyer_identity.as_deref())
                .or_else(|| Self::id_of(WaffoWebhookData::meta_text(meta, Self::META_USER_ID).as_deref())),
            checkout_id: Self::id_of(data.order_merchant_external_id.as_deref())
                .or_else(|| Self::id_of(WaffoWebhookData::meta_text(meta, Self::META_CHECKOUT_ID).as_deref())),
            price_code: WaffoWebhookData::meta_text(data.product_metadata.as_ref(), Self::PRICE_CODE_KEY)
                .or_else(|| WaffoWebhookData::meta_text(meta, Self::PRICE_CODE_KEY)),
            occurred_at_ms,
            period_start_ms: Self::millis_of(data.current_period_start.as_deref()),
            period_end_ms: Self::millis_of(data.current_period_end.as_deref()),
            canceled_at_ms: Self::millis_of(data.canceled_at.as_deref()),
            charge: (action == PaymentAction::Paid).then(|| Self::charge_of(data)).flatten(),
            change_effective_at_ms: data
                .plan_change
                .as_ref()
                .and_then(|change| Self::millis_of(change.effective_date.as_deref())),
            currency: data.currency.clone().filter(|currency| !currency.is_empty()),
            // 订阅事件上 `amount` 已弃用，替代是 `planPrice.total`（本期方案标价）
            amount: WaffoWebhookData::amount_text(data.plan_price.as_ref().and_then(|price| price.total.as_ref()))
                .or_else(|| WaffoWebhookData::amount_text(data.amount.as_ref())),
            payload,
        }
    }

    fn action_of(event_type: &str) -> PaymentAction {
        match event_type {
            "subscription.activated" => PaymentAction::Activated,
            "subscription.renewed" | "subscription.recovered" => PaymentAction::Renewed,
            "subscription.past_due" => PaymentAction::PastDue,
            "subscription.canceling" => PaymentAction::Canceling,
            "subscription.uncanceled" => PaymentAction::Uncanceled,
            "subscription.canceled" => PaymentAction::Ended,
            "subscription.plan_changed" => PaymentAction::PlanChanged,
            "subscription.plan_change_scheduled" => PaymentAction::PlanChangeScheduled,
            "subscription.plan_change_failed" => PaymentAction::PlanChangeFailed,
            "subscription.payment_succeeded" => PaymentAction::Paid,
            _ => PaymentAction::Ignored,
        }
    }

    /// 扣款明细；缺付款 id、币种或金额时为 `None`（账不能记一半，转人工）。
    /// 金额取 `chargedAmount`（本次实扣），缺了退回已弃用的 `amount`；不取标价：换方案按天折抵后两者不等，账单要记实扣。
    fn charge_of(data: &WaffoWebhookData) -> Option<PaymentCharge> {
        let amount = WaffoWebhookData::amount_text(data.charged_amount.as_ref())
            .or_else(|| WaffoWebhookData::amount_text(data.amount.as_ref()))?;
        Some(PaymentCharge {
            external_payment_id: data.payment_id.clone().filter(|id| !id.is_empty())?,
            currency: data.currency.clone().filter(|currency| !currency.is_empty())?,
            amount,
            tax_amount: WaffoWebhookData::amount_text(data.list_price.as_ref().and_then(|price| price.tax_amount.as_ref())),
            method: data.payment_method.clone().filter(|method| !method.is_empty()),
            card_last4: data.payment_last4.clone().filter(|last4| !last4.is_empty()),
        })
    }

    /// 按店铺签买家令牌（换方案确认页、恢复订阅、门户）。
    async fn store_token(&self, user_id: i64, purpose: Option<&str>) -> Result<WaffoSessionToken, BillingError> {
        let mut body = json!({ "storeId": self.client.store_id(), "buyerIdentity": user_id.to_string() });
        if let Some(purpose) = purpose {
            body["purpose"] = json!(purpose);
        }
        self.client
            .action(Self::ISSUE_TOKEN_PATH, &body, None)
            .await
            .map_err(|err| Self::failed("issue buyer token", &err))
    }

    fn hosted(&self, session: WaffoCheckoutSession, token: &str) -> Result<HostedSession, BillingError> {
        let url = self.client.hosted_url(&session.checkout_url, Some(token)).map_err(|err| {
            error!(error = ?err, "build waffo checkout url");
            BillingError::GatewayFailed
        })?;
        let fallback = Utc::now().timestamp_millis() + Self::CHECKOUT_TTL_SECONDS * 1000;
        Ok(HostedSession {
            session_id: session.session_id,
            url,
            expires_at_ms: Self::millis_of(session.expires_at.as_deref()).unwrap_or(fallback),
        })
    }

    /// 订单 metadata（平铺的字符串键值）：回调认用户、结账单、价格的兜底来源。
    fn metadata_of(args: &CheckoutArgs) -> Value {
        let mut meta = serde_json::Map::new();
        meta.insert(Self::META_USER_ID.to_owned(), json!(args.user_id.to_string()));
        meta.insert(Self::META_CHECKOUT_ID.to_owned(), json!(args.checkout_id.to_string()));
        meta.insert(Self::PRICE_CODE_KEY.to_owned(), json!(args.price.code));
        Value::Object(meta)
    }

    /// `successUrl` 必须是 https 的完整公网地址：相对路径或 http 建单时不报错，买家**付款时**才被通道拒
    /// （买家只看到「支付失败」，meme 实测）。本地 http 联调时不传，付完停在收银台的成功页。
    fn attach_success_url(body: &mut Value, success_url: &str) {
        if success_url.starts_with("https://") {
            body["successUrl"] = json!(success_url);
        }
    }

    fn timing_of(timing: ChangeTiming) -> &'static str {
        match timing {
            ChangeTiming::Immediate => "immediate",
            ChangeTiming::NextPeriod => "next_period",
        }
    }

    /// 我们自己传出去的 id（用户 id、结账单号）都是雪花数字串；别的值（测试事件、别家的单）当没有。
    fn id_of(value: Option<&str>) -> Option<i64> {
        let value = value?;
        if value.is_empty() || value.len() > 20 || !value.bytes().all(|b| b.is_ascii_digit()) {
            return None;
        }
        value.parse().ok()
    }

    /// ISO 时刻 → 毫秒。Waffo 的周期字段只到日期（`2026-12-04`），按当天 UTC 零点算。
    pub fn millis_of(value: Option<&str>) -> Option<i64> {
        let value = value?.trim();
        if value.is_empty() {
            return None;
        }
        if let Ok(at) = DateTime::parse_from_rfc3339(value) {
            return Some(at.timestamp_millis());
        }
        let day = NaiveDate::parse_from_str(value, "%Y-%m-%d").ok()?;
        Some(day.and_hms_opt(0, 0, 0)?.and_utc().timestamp_millis())
    }

    /// 「已经取消过了」的 400 → 渠道当前状态换算成的本地状态；不是这类错误为 `None`。
    /// 依赖文案「current status: X」是不得已：接口没有结构化错误码（同 meme / prow）。
    fn already_canceled(err: &WaffoError) -> Option<SubscriptionStatus> {
        if err.rejection_status() != Some(400) {
            return None;
        }
        let text = err.rejection_text().to_lowercase();
        let (_, rest) = text.split_once("current status:")?;
        let status: String = rest
            .trim_start()
            .chars()
            .take_while(|c| c.is_ascii_alphabetic() || *c == '_')
            .collect();
        match status.as_str() {
            "canceling" => Some(SubscriptionStatus::Canceling),
            "canceled" | "closed" | "expired" => Some(SubscriptionStatus::Ended),
            _ => None,
        }
    }

    /// 渠道对换方案的拒绝 → [`PlanChangeBlock`]（认文档错误表的原文）；认不出的按调用失败处理。
    fn plan_change_failed(err: &WaffoError) -> BillingError {
        let text = err.rejection_text().to_lowercase();
        let block = if text.contains("only an active subscription") {
            Some(PlanChangeBlock::NotActive)
        } else if text.contains("already has a confirmed plan change") {
            Some(PlanChangeBlock::ChangePending)
        } else if text.contains("requires at least") {
            Some(PlanChangeBlock::PeriodEnding)
        } else {
            None
        };
        match block {
            Some(block) => {
                warn!(error = %err, "waffo refused plan change");
                BillingError::PlanChangeBlocked(block)
            }
            None => Self::failed("create plan change session", err),
        }
    }

    /// 记日志（不含请求体与令牌）并转成「渠道失败」。
    fn failed(action: &str, err: &WaffoError) -> BillingError {
        error!(error = %err, action, "waffo call failed");
        BillingError::GatewayFailed
    }
}
