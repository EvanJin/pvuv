use std::time::Duration;

use anyhow::{Context, bail};
use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use serde::Deserialize;

/// Google OAuth 客户端凭据（源站经 `UVMETER_GOOGLE__CLIENT_ID` / `__CLIENT_SECRET` 注入）。
#[derive(Debug, Clone, Deserialize)]
pub struct GoogleConfig {
    pub client_id: String,
    pub client_secret: String,
}

/// Google OAuth 2.0 授权码换取身份（只认 Google 协议，不认业务）。
#[derive(Debug, Clone)]
pub struct GoogleOAuthClient {
    http: reqwest::Client,
    client_id: String,
    client_secret: String,
}

/// id_token 里本项目用到的声明。
#[derive(Debug, Clone, Deserialize)]
pub struct GoogleIdClaims {
    pub iss: String,
    pub aud: String,
    /// Google 账号的稳定标识。
    pub sub: String,
    pub email: String,
    #[serde(default)]
    pub email_verified: bool,
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub picture: Option<String>,
}

#[derive(Debug, Deserialize)]
struct TokenResponse {
    id_token: String,
}

impl GoogleOAuthClient {
    const TOKEN_URL: &'static str = "https://oauth2.googleapis.com/token";
    /// 换码超时 10 秒：用户在回调页等着，超时就让前端给出重试入口（与 meme 一致）。
    const REQUEST_TIMEOUT: Duration = Duration::from_secs(10);

    pub fn new(config: &GoogleConfig) -> anyhow::Result<Self> {
        let http = reqwest::Client::builder()
            .timeout(Self::REQUEST_TIMEOUT)
            .build()
            .context("build google http client")?;
        Ok(Self {
            http,
            client_id: config.client_id.clone(),
            client_secret: config.client_secret.clone(),
        })
    }

    /// 用授权码换 id_token 并读出声明。
    ///
    /// 不验 id_token 签名：它是本服务带着 client_secret 经 TLS 直接从 Google 令牌端点拿到的，
    /// OIDC Core 3.1.3.7 允许这种情况跳过验签。仍然校验 `iss` 与 `aud`，挡住配置错误导致的串用。
    pub async fn exchange_code(&self, code: &str, redirect_uri: &str) -> anyhow::Result<GoogleIdClaims> {
        let response = self
            .http
            .post(Self::TOKEN_URL)
            .form(&[
                ("code", code),
                ("client_id", self.client_id.as_str()),
                ("client_secret", self.client_secret.as_str()),
                ("redirect_uri", redirect_uri),
                ("grant_type", "authorization_code"),
            ])
            .send()
            .await
            .context("request google token endpoint")?;
        let status = response.status();
        if !status.is_success() {
            let body = response.text().await.unwrap_or_default();
            bail!("google token endpoint returned {status}: {body}");
        }
        let token: TokenResponse = response.json().await.context("decode google token response")?;
        let claims = Self::decode_claims(&token.id_token)?;
        self.check_claims(&claims)?;
        Ok(claims)
    }

    /// 取 JWT 的 payload 段做 base64url 解码。
    fn decode_claims(id_token: &str) -> anyhow::Result<GoogleIdClaims> {
        let payload = id_token.split('.').nth(1).context("malformed id_token")?;
        let bytes = URL_SAFE_NO_PAD.decode(payload).context("decode id_token payload")?;
        serde_json::from_slice(&bytes).context("parse id_token claims")
    }

    fn check_claims(&self, claims: &GoogleIdClaims) -> anyhow::Result<()> {
        let issuer = claims.iss.trim_start_matches("https://");
        if issuer != "accounts.google.com" {
            bail!("unexpected id_token issuer {}", claims.iss);
        }
        if claims.aud != self.client_id {
            bail!("id_token audience does not match client_id");
        }
        Ok(())
    }
}
