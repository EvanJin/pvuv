use std::time::Duration;

use anyhow::{Context, bail};
use serde::Serialize;
use serde::de::DeserializeOwned;
use serde::Deserialize;

use crate::config::CloudflareConfig;

/// Cloudflare REST API 的公共封装：鉴权、超时、`{success, errors, result}` 信封解析。
///
/// 只认 Cloudflare 协议，不认业务；队列拉取、KV 写回等各自的客户端都建立在它之上。
#[derive(Debug, Clone)]
pub struct CloudflareApiClient {
    http: reqwest::Client,
    account_id: String,
    api_token: String,
}

/// Cloudflare API 的统一响应信封。
#[derive(Debug, Deserialize)]
struct ApiEnvelope<R> {
    success: bool,
    #[serde(default)]
    errors: Vec<ApiMessage>,
    result: Option<R>,
}

#[derive(Debug, Deserialize)]
struct ApiMessage {
    code: i64,
    message: String,
}

impl CloudflareApiClient {
    const BASE_URL: &'static str = "https://api.cloudflare.com/client/v4";
    /// 单请求超时。队列 pull 正常在百毫秒级返回，30 秒足以覆盖网络抖动。
    const REQUEST_TIMEOUT: Duration = Duration::from_secs(30);

    pub fn new(config: &CloudflareConfig) -> anyhow::Result<Self> {
        let http = reqwest::Client::builder()
            .timeout(Self::REQUEST_TIMEOUT)
            .build()
            .context("build cloudflare http client")?;
        Ok(Self {
            http,
            account_id: config.account_id.clone(),
            api_token: config.api_token.clone(),
        })
    }

    /// 以账户为前缀 POST JSON，例如 `path = "queues/{id}/messages/pull"`。
    pub async fn post_account<B, R>(&self, path: &str, body: &B) -> anyhow::Result<R>
    where
        B: Serialize + ?Sized,
        R: DeserializeOwned,
    {
        let url = format!("{}/accounts/{}/{}", Self::BASE_URL, self.account_id, path.trim_start_matches('/'));
        let response = self
            .http
            .post(&url)
            .bearer_auth(&self.api_token)
            .json(body)
            .send()
            .await
            .with_context(|| format!("POST {path}"))?;
        let status = response.status();
        let envelope: ApiEnvelope<R> = response
            .json()
            .await
            .with_context(|| format!("decode response of POST {path} ({status})"))?;
        if !envelope.success {
            let errors: Vec<String> = envelope
                .errors
                .iter()
                .map(|e| format!("{}: {}", e.code, e.message))
                .collect();
            bail!("cloudflare POST {path} failed ({status}): {}", errors.join("; "));
        }
        envelope
            .result
            .with_context(|| format!("cloudflare POST {path} returned no result"))
    }
}
