use std::time::Duration;

use anyhow::{Context, bail};
use serde::Serialize;
use serde::de::DeserializeOwned;
use serde::Deserialize;

/// Cloudflare REST API 的公共封装：鉴权、超时、`{success, errors, result}` 信封解析。
///
/// 只认 Cloudflare 协议，不认业务；队列拉取、KV 写回等各自的客户端都建立在它之上。
/// 构造只收账号与令牌：源站的 `CloudflareConfig` 里还有队列、KV 命名空间这类按用途区分的 id，那是业务侧的配置。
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

    /// `api_token` 需要 Queues 读写与 Workers KV 写权限。
    pub fn new(account_id: &str, api_token: &str) -> anyhow::Result<Self> {
        let http = reqwest::Client::builder()
            .timeout(Self::REQUEST_TIMEOUT)
            .build()
            .context("build cloudflare http client")?;
        Ok(Self {
            http,
            account_id: account_id.to_owned(),
            api_token: api_token.to_owned(),
        })
    }

    /// 以账户为前缀 POST JSON，例如 `path = "queues/{id}/messages/pull"`。要求响应带 `result`。
    pub async fn post_account<B, R>(&self, path: &str, body: &B) -> anyhow::Result<R>
    where
        B: Serialize + ?Sized,
        R: DeserializeOwned,
    {
        let request = self.http.post(self.account_url(path)).json(body);
        self.execute::<R>("POST", path, request)
            .await?
            .with_context(|| format!("cloudflare POST {path} returned no result"))
    }

    /// 以账户为前缀 PUT 纯文本（KV 写值用：值按原样存，不经 JSON 包一层）。
    pub async fn put_account_text(&self, path: &str, body: String) -> anyhow::Result<()> {
        let request = self
            .http
            .put(self.account_url(path))
            .header(reqwest::header::CONTENT_TYPE, "text/plain")
            .body(body);
        self.execute::<serde_json::Value>("PUT", path, request).await?;
        Ok(())
    }

    /// 以账户为前缀 DELETE。
    pub async fn delete_account(&self, path: &str) -> anyhow::Result<()> {
        let request = self.http.delete(self.account_url(path));
        self.execute::<serde_json::Value>("DELETE", path, request).await?;
        Ok(())
    }

    fn account_url(&self, path: &str) -> String {
        format!("{}/accounts/{}/{}", Self::BASE_URL, self.account_id, path.trim_start_matches('/'))
    }

    /// 发送并解析信封；`success = false` 时把 Cloudflare 的错误码与信息拼进错误。`result` 可能为空（如 KV 写入）。
    async fn execute<R: DeserializeOwned>(
        &self,
        method: &str,
        path: &str,
        request: reqwest::RequestBuilder,
    ) -> anyhow::Result<Option<R>> {
        let response = request
            .bearer_auth(&self.api_token)
            .send()
            .await
            .with_context(|| format!("{method} {path}"))?;
        let status = response.status();
        let envelope: ApiEnvelope<R> = response
            .json()
            .await
            .with_context(|| format!("decode response of {method} {path} ({status})"))?;
        if !envelope.success {
            let errors: Vec<String> = envelope
                .errors
                .iter()
                .map(|e| format!("{}: {}", e.code, e.message))
                .collect();
            bail!("cloudflare {method} {path} failed ({status}): {}", errors.join("; "));
        }
        Ok(envelope.result)
    }
}
