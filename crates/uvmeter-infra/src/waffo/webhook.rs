use std::collections::HashMap;

use anyhow::Context;
use serde::Deserialize;
use serde_json::Value;
use thiserror::Error;

use crate::waffo::WaffoEnvironment;
use crate::waffo::keys::WaffoWebhookKey;

/// Waffo 回调验签（照 SDK 0.26 的 `verifyWebhook`）。
///
/// 签名头 `x-waffo-signature: t=<毫秒>,v1=<base64>`，签名原文 `{t}.{原始请求体}` —— 必须用**原始字节**验，
/// 先解析再序列化回去的 JSON 与原文不一定逐字相同，所以回调路由不能走 JSON 提取器。
///
/// 验签只证明「这是 Waffo 发的」，不证明「是发给这家店、这个环境的」：同一商户下别的店铺、或测试与正式配错了回调地址，
/// 推过来的事件同样验签通过，所以还要比对 `storeId` 与 `mode`（照 meme）。
#[derive(Debug, Clone)]
pub struct WaffoWebhookVerifier {
    key: WaffoWebhookKey,
    store_id: String,
    environment: WaffoEnvironment,
}

/// 验签通过的事件：解析好的字段 + 原样的 JSON（存进流水，重放与人工核对用）。
#[derive(Debug, Clone)]
pub struct VerifiedWebhook {
    pub event: WaffoWebhookEvent,
    pub payload: Value,
}

/// 回调被拒的原因（都回 401，Waffo 不会把它当成「稍后重试」）。
#[derive(Debug, Error)]
pub enum WebhookRejected {
    /// 根本没带签名头（空值同样算没带）：一定不是 Waffo（扫描器、手敲的请求），调用方可以不当回事。
    #[error("missing signature header")]
    MissingHeader,
    #[error("malformed signature header")]
    MalformedHeader,
    #[error("signature timestamp outside tolerance")]
    Stale,
    #[error("invalid signature")]
    BadSignature,
    #[error("store {0} is not ours")]
    ForeignStore(String),
    #[error("mode {0} does not match this environment")]
    WrongMode(String),
    #[error("payload is not a waffo event: {0}")]
    Malformed(String),
}

/// Waffo 回调事件（只列用到的字段；线上是 camelCase）。
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WaffoWebhookEvent {
    /// 投递记录 id（UUID）。
    #[serde(default)]
    pub id: String,
    /// 事件时刻（ISO 8601 UTC）。
    #[serde(default)]
    pub timestamp: String,
    pub event_type: String,
    /// 业务事件 id（付款 id、订单 id；取消中 / 续费这类可重复事件带事件时刻或周期后缀）。
    #[serde(default)]
    pub event_id: String,
    pub store_id: String,
    pub mode: String,
    #[serde(default)]
    pub data: WaffoWebhookData,
}

/// 事件的 `data`。金额是展示用字符串（`"9.00"`），个别旧事件可能给数字 —— 都按 [`Value`] 收、用时再转，
/// 免得一个字段的形状不同就让整条事件解析失败、被 Waffo 无限重投。
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WaffoWebhookData {
    #[serde(default)]
    pub order_id: String,
    #[serde(default)]
    pub order_status: Option<String>,
    /// 建会话时传的 `buyerIdentity`（本站是用户 id）。
    #[serde(default)]
    pub merchant_provided_buyer_identity: Option<String>,
    /// 建会话时传的 `orderMerchantExternalId`（本站结账单号）。
    #[serde(default)]
    pub order_merchant_external_id: Option<String>,
    #[serde(default)]
    pub currency: Option<String>,
    #[serde(default)]
    pub order_metadata: Option<HashMap<String, Value>>,
    #[serde(default)]
    pub product_metadata: Option<HashMap<String, Value>>,
    /// 本次实扣（只在付款事件上）。
    #[serde(default)]
    pub charged_amount: Option<Value>,
    /// 已弃用的通用金额字段，缺 `chargedAmount` / `planPrice` 时兜底。
    #[serde(default)]
    pub amount: Option<Value>,
    #[serde(default)]
    pub list_price: Option<WaffoPriceBreakdown>,
    #[serde(default)]
    pub plan_price: Option<WaffoPriceBreakdown>,
    #[serde(default)]
    pub payment_id: Option<String>,
    #[serde(default)]
    pub payment_method: Option<String>,
    #[serde(default)]
    pub payment_last4: Option<String>,
    #[serde(default)]
    pub current_period_start: Option<String>,
    #[serde(default)]
    pub current_period_end: Option<String>,
    #[serde(default)]
    pub canceled_at: Option<String>,
    /// 换方案对照（SDK 0.26 的类型里没有，按文档的形状读）。
    #[serde(default)]
    pub plan_change: Option<WaffoPlanChange>,
}

/// 价格拆分：`total` 含税、`taxAmount` 税额。
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WaffoPriceBreakdown {
    #[serde(default)]
    pub total: Option<Value>,
    #[serde(default)]
    pub tax_amount: Option<Value>,
}

/// `data.planChange`。
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WaffoPlanChange {
    /// `upgrade` / `downgrade` / `same_price`。
    #[serde(default)]
    pub direction: Option<String>,
    #[serde(default)]
    pub effective_date: Option<String>,
    #[serde(default)]
    pub charged_amount: Option<Value>,
}

impl WaffoWebhookVerifier {
    pub const SIGNATURE_HEADER: &'static str = "x-waffo-signature";
    /// 签名时刻最多早于现在 45 分钟：重投沿用首投的签名头，最后一次重投约在 31 分钟后到（SDK 默认值，不收紧）。
    const PAST_TOLERANCE_MS: i64 = 45 * 60 * 1000;
    /// 最多晚于现在 60 秒（时钟偏差）。
    const FUTURE_TOLERANCE_MS: i64 = 60 * 1000;

    pub fn new(store_id: &str, environment: WaffoEnvironment) -> anyhow::Result<Self> {
        Ok(Self {
            key: WaffoWebhookKey::of(environment)?,
            store_id: store_id.to_owned(),
            environment,
        })
    }

    /// 验签并解析。`now_ms` 由调用方给（应用机器的时钟；与签名时刻比，库时钟帮不上忙）。
    pub fn verify(&self, header: Option<&str>, raw_body: &str, now_ms: i64) -> Result<VerifiedWebhook, WebhookRejected> {
        let header = header
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .ok_or(WebhookRejected::MissingHeader)?;
        let (timestamp, signature) = Self::parse_header(header)?;
        let signed_at: i64 = timestamp.parse().map_err(|_| WebhookRejected::MalformedHeader)?;
        let age = now_ms - signed_at;
        if !(-Self::FUTURE_TOLERANCE_MS..=Self::PAST_TOLERANCE_MS).contains(&age) {
            return Err(WebhookRejected::Stale);
        }
        if !self.key.verify_base64(&format!("{timestamp}.{raw_body}"), signature) {
            return Err(WebhookRejected::BadSignature);
        }
        let verified = Self::decode(raw_body).map_err(|err| WebhookRejected::Malformed(err.to_string()))?;
        if verified.event.store_id != self.store_id {
            return Err(WebhookRejected::ForeignStore(verified.event.store_id));
        }
        if verified.event.mode != self.environment.as_str() {
            return Err(WebhookRejected::WrongMode(verified.event.mode));
        }
        Ok(verified)
    }

    /// 解析已存下的事件（重放用；入库前已经验过签）。
    pub fn decode(raw_body: &str) -> anyhow::Result<VerifiedWebhook> {
        let payload: Value = serde_json::from_str(raw_body).context("webhook body is not JSON")?;
        let event = serde_json::from_value(payload.clone()).context("webhook body is not a waffo event")?;
        Ok(VerifiedWebhook { event, payload })
    }

    /// `t=…,v1=…`（顺序不定，多余的键忽略）。
    fn parse_header(header: &str) -> Result<(&str, &str), WebhookRejected> {
        let mut timestamp = "";
        let mut signature = "";
        for pair in header.split(',') {
            let Some((key, value)) = pair.split_once('=') else {
                continue;
            };
            match key.trim() {
                "t" => timestamp = value.trim(),
                "v1" => signature = value.trim(),
                _ => {}
            }
        }
        if timestamp.is_empty() || signature.is_empty() {
            return Err(WebhookRejected::MalformedHeader);
        }
        Ok((timestamp, signature))
    }
}

impl WaffoWebhookData {
    /// 金额字段 → 展示字符串（字符串原样；数字转成文本；空串、null 当没有）。
    pub fn amount_text(value: Option<&Value>) -> Option<String> {
        match value? {
            Value::String(text) if !text.trim().is_empty() => Some(text.trim().to_owned()),
            Value::Number(number) => Some(number.to_string()),
            _ => None,
        }
    }

    /// metadata 里的字符串值。
    pub fn meta_text(metadata: Option<&HashMap<String, Value>>, key: &str) -> Option<String> {
        match metadata?.get(key)? {
            Value::String(text) if !text.is_empty() => Some(text.clone()),
            _ => None,
        }
    }
}
