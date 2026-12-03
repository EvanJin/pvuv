use std::time::{Duration, SystemTime, UNIX_EPOCH};

use anyhow::{Context, anyhow};
use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};
use thiserror::Error;
use url::Url;

use crate::waffo::keys::WaffoSigningKey;
use crate::waffo::{WaffoConfig, WaffoEnvironment};

/// Waffo 商户 API 的客户端：签名、超时、`{data, errors}` 信封解析、托管页链接。
///
/// 照 SDK 0.26 的 `HttpClient` / `CustomerHttpClient`：
/// - 商户请求（API Key）：`POST`，头带 `X-Merchant-Id` / `X-Timestamp`（Unix 秒）/ `X-Signature`，
///   签名原文 `POST\n{path}\n{timestamp}\n{base64(sha256(body))}`，body 就是发出去的那串 JSON（签的和发的必须是同一串字节）；
/// - 客户请求（买家会话令牌）：`Authorization: Bearer` + `X-Environment`，两个头缺一不可；
/// - 响应信封 `{data, errors?, warnings?}`：有 `errors` 就是失败，HTTP 状态不可靠（SDK 也只看 `errors`）。
///
/// Waffo 线上字段是 camelCase（外部契约，照它的写法）；本站前后端之间仍一律 snake_case。
/// 请求与响应体里有买家令牌、托管页链接，**都不进日志**；失败只记路径、状态与渠道给的错误文案。
#[derive(Debug, Clone)]
pub struct WaffoClient {
    /// 业务调用：8 秒。回调处理里也会调渠道（重复订阅时取消新单），Waffo 要求回调 10 秒内应答（照 meme）。
    http: reqwest::Client,
    /// 商品目录维护（CLI）：60 秒。meme 在测试环境实测建一个商品要 8 秒以上。
    admin_http: reqwest::Client,
    key: WaffoSigningKey,
    merchant_id: String,
    store_id: String,
    environment: WaffoEnvironment,
    base_url: String,
}

/// 调用 Waffo 失败。`Rejected` 是渠道明确拒绝（带它的错误文案，调用方有时要按文案认出「已取消过」这类不算失败的情况）；
/// `Transport` 是网络、超时、响应不是 JSON 之类。
#[derive(Debug, Error)]
pub enum WaffoError {
    #[error("waffo {path} rejected ({status}): {}", messages.join("; "))]
    Rejected {
        path: String,
        status: u16,
        messages: Vec<String>,
    },
    #[error(transparent)]
    Transport(#[from] anyhow::Error),
}

impl WaffoError {
    /// 渠道给的错误文案拼成一行；不是渠道拒绝时为空。
    pub fn rejection_text(&self) -> String {
        match self {
            Self::Rejected { messages, .. } => messages.join(" "),
            Self::Transport(_) => String::new(),
        }
    }

    /// 渠道拒绝时的 HTTP 状态。
    pub fn rejection_status(&self) -> Option<u16> {
        match self {
            Self::Rejected { status, .. } => Some(*status),
            Self::Transport(_) => None,
        }
    }
}

/// Waffo 的响应信封（动作接口与 GraphQL 同形）。
#[derive(Debug, Deserialize)]
struct WaffoEnvelope {
    #[serde(default)]
    data: Option<Value>,
    #[serde(default)]
    errors: Vec<WaffoNotice>,
}

#[derive(Debug, Deserialize)]
struct WaffoNotice {
    #[serde(default)]
    message: String,
}

/// `issue-session-token` 的结果。`purpose: "portal"` 时另带门户地址（链接 = `portalUrl#token=…`）。
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WaffoSessionToken {
    pub token: String,
    #[serde(default)]
    pub expires_at: Option<String>,
    #[serde(default)]
    pub portal_url: Option<String>,
}

/// `checkout/create-session` 的结果（新签与换方案同一个接口）。
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WaffoCheckoutSession {
    pub session_id: String,
    pub checkout_url: String,
    #[serde(default)]
    pub expires_at: Option<String>,
}

/// 取消 / 恢复订阅的结果：订单 id 与之后的状态（`canceling` / `canceled` / `active` …）。
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WaffoOrderStatus {
    pub order_id: String,
    pub status: String,
}

/// GraphQL 请求体。
#[derive(Debug, Serialize)]
struct GraphqlRequest<'a> {
    query: &'a str,
    variables: Value,
}

impl WaffoClient {
    const BUSINESS_TIMEOUT: Duration = Duration::from_secs(8);
    const ADMIN_TIMEOUT: Duration = Duration::from_secs(60);
    const GRAPHQL_PATH: &'static str = "/v1/graphql";

    pub fn new(config: &WaffoConfig) -> anyhow::Result<Self> {
        let build = |timeout| {
            reqwest::Client::builder()
                .timeout(timeout)
                .build()
                .context("build waffo http client")
        };
        Ok(Self {
            http: build(Self::BUSINESS_TIMEOUT)?,
            admin_http: build(Self::ADMIN_TIMEOUT)?,
            key: WaffoSigningKey::parse(&config.private_key)?,
            merchant_id: config.merchant_id.clone(),
            store_id: config.store_id.clone(),
            environment: config.environment,
            base_url: config.api_base_url.trim_end_matches('/').to_owned(),
        })
    }

    pub fn store_id(&self) -> &str {
        &self.store_id
    }

    pub fn environment(&self) -> WaffoEnvironment {
        self.environment
    }

    /// 业务动作（8 秒超时）。`idempotency_key` 给建会话这类「重试不能开出第二份」的请求。
    pub async fn action<B, R>(&self, path: &str, body: &B, idempotency_key: Option<&str>) -> Result<R, WaffoError>
    where
        B: Serialize + ?Sized,
        R: DeserializeOwned,
    {
        let data = self.signed_post(&self.http, path, body, idempotency_key).await?;
        Self::decode(path, data)
    }

    /// 商品目录维护的动作（60 秒超时，只给 CLI 用）。
    pub async fn admin_action<B, R>(&self, path: &str, body: &B) -> Result<R, WaffoError>
    where
        B: Serialize + ?Sized,
        R: DeserializeOwned,
    {
        let data = self.signed_post(&self.admin_http, path, body, None).await?;
        Self::decode(path, data)
    }

    /// GraphQL 查询（只读；Waffo 的 GraphQL 不支持 mutation）。`admin` 为 true 时用 60 秒超时。
    pub async fn graphql<R: DeserializeOwned>(&self, query: &str, variables: Value, admin: bool) -> Result<R, WaffoError> {
        let http = if admin { &self.admin_http } else { &self.http };
        let body = GraphqlRequest { query, variables };
        let data = self.signed_post(http, Self::GRAPHQL_PATH, &body, None).await?;
        Self::decode(Self::GRAPHQL_PATH, data)
    }

    /// 以买家身份调用（令牌来自 `issue-session-token`）。撤销取消只开放在买家侧。
    pub async fn customer_action<B, R>(&self, token: &str, path: &str, body: &B) -> Result<R, WaffoError>
    where
        B: Serialize + ?Sized,
        R: DeserializeOwned,
    {
        let request = self
            .http
            .post(self.url(path))
            .header(reqwest::header::CONTENT_TYPE, "application/json")
            .header(reqwest::header::AUTHORIZATION, format!("Bearer {token}"))
            .header("X-Environment", self.environment.as_str())
            .body(serde_json::to_string(body).context("encode waffo request")?);
        let data = Self::send(path, request).await?;
        Self::decode(path, data)
    }

    /// Waffo 托管页（收银台、换方案确认页、门户）的最终链接。
    ///
    /// 测试环境带 `?test=true`，否则确认时报 `Environment mismatch`、门户里看不到测试订单（meme 实测）；
    /// 买家令牌放 fragment（`#token=…`）：页面读完就从地址栏抹掉，不进服务端日志与 referrer。
    /// 用 `Url` 拼：渠道给的链接已带查询串时不会拼出第二个 `?`。
    pub fn hosted_url(&self, url: &str, token: Option<&str>) -> anyhow::Result<String> {
        let mut url = Url::parse(url).context("waffo returned an invalid hosted page url")?;
        if self.environment == WaffoEnvironment::Test {
            let kept: Vec<(String, String)> = url
                .query_pairs()
                .filter(|(name, _)| name != "test")
                .map(|(name, value)| (name.into_owned(), value.into_owned()))
                .collect();
            url.query_pairs_mut().clear().extend_pairs(kept).append_pair("test", "true");
        }
        if let Some(token) = token {
            url.set_fragment(Some(&format!("token={token}")));
        }
        Ok(url.to_string())
    }

    async fn signed_post<B>(
        &self,
        http: &reqwest::Client,
        path: &str,
        body: &B,
        idempotency_key: Option<&str>,
    ) -> Result<Value, WaffoError>
    where
        B: Serialize + ?Sized,
    {
        let body = serde_json::to_string(body).context("encode waffo request")?;
        let timestamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .context("system clock before 1970")?
            .as_secs()
            .to_string();
        let body_hash = STANDARD.encode(Sha256::digest(body.as_bytes()));
        let signature = self.key.sign_base64(&format!("POST\n{path}\n{timestamp}\n{body_hash}"));
        let mut request = http
            .post(self.url(path))
            .header(reqwest::header::CONTENT_TYPE, "application/json")
            .header("X-Merchant-Id", &self.merchant_id)
            .header("X-Timestamp", timestamp)
            .header("X-Signature", signature)
            .body(body);
        if let Some(key) = idempotency_key {
            request = request.header("X-Idempotency-Key", key);
        }
        Self::send(path, request).await
    }

    /// 发请求并拆信封：有 `errors` 即失败（不论 HTTP 状态）；没有 `data` 也算失败。
    async fn send(path: &str, request: reqwest::RequestBuilder) -> Result<Value, WaffoError> {
        let response = request
            .send()
            .await
            .with_context(|| format!("request waffo {path}"))?;
        let status = response.status().as_u16();
        let envelope: WaffoEnvelope = response
            .json()
            .await
            .with_context(|| format!("waffo {path} returned non-JSON ({status})"))?;
        if !envelope.errors.is_empty() {
            return Err(WaffoError::Rejected {
                path: path.to_owned(),
                status,
                messages: envelope.errors.into_iter().map(|notice| notice.message).collect(),
            });
        }
        envelope
            .data
            .ok_or_else(|| WaffoError::Transport(anyhow!("waffo {path} returned no data ({status})")))
    }

    fn decode<R: DeserializeOwned>(path: &str, data: Value) -> Result<R, WaffoError> {
        serde_json::from_value(data).map_err(|err| WaffoError::Transport(anyhow!("decode waffo {path} response: {err}")))
    }

    fn url(&self, path: &str) -> String {
        format!("{}{path}", self.base_url)
    }
}
