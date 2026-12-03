use chrono::{Duration, Utc};
use tracing::warn;

use crate::config::AuthConfig;
use crate::http::error::ApiError;
use crate::infra::google::GoogleOAuthClient;
use crate::modules::auth::domain::{GoogleLoginRequest, User};
use crate::modules::auth::error::AuthError;
use crate::modules::auth::session_repository::SessionRepository;
use crate::modules::auth::session_token::SessionToken;
use crate::modules::auth::user_repository::UserRepository;

/// 登录业务：Google 换码 → 校验 → 建号/更新 → 开会话。
#[derive(Debug, Clone)]
pub struct AuthService {
    google: Option<GoogleOAuthClient>,
    users: UserRepository,
    sessions: SessionRepository,
    /// 回调地址必须是 `{app_base_url}/oauth/callback`。
    callback_url: String,
    allowed_emails: Vec<String>,
    session_days: i64,
}

impl AuthService {
    pub fn new(
        google: Option<GoogleOAuthClient>,
        users: UserRepository,
        sessions: SessionRepository,
        config: &AuthConfig,
    ) -> Self {
        Self {
            google,
            users,
            sessions,
            callback_url: format!("{}/oauth/callback", config.app_base_url.trim_end_matches('/')),
            allowed_emails: config.allowed_emails(),
            session_days: config.session_days,
        }
    }

    /// Google 登录。成功返回用户与会话令牌明文（由调用方写进 cookie）。
    pub async fn login_with_google(&self, request: &GoogleLoginRequest) -> Result<(User, String), ApiError> {
        // 回调地址逐字比对：它决定授权码换给谁，不能信前端随便传。
        if request.redirect_uri != self.callback_url {
            return Err(AuthError::InvalidRedirect.into());
        }
        let google = self.google.as_ref().ok_or(AuthError::GoogleNotConfigured)?;
        let claims = match google.exchange_code(&request.code, &request.redirect_uri).await {
            Ok(claims) => claims,
            Err(err) => {
                warn!(error = ?err, "google code exchange failed");
                return Err(AuthError::GoogleExchangeFailed.into());
            }
        };
        if !claims.email_verified {
            return Err(AuthError::EmailUnverified.into());
        }
        if !self.is_allowed(&claims.email) {
            return Err(AuthError::EmailNotAllowed.into());
        }

        let user = self
            .users
            .upsert_google(&claims)
            .await?
            .ok_or(AuthError::AccountDeleted)?;
        let (raw, hash) = SessionToken::generate();
        let expires_at = Utc::now() + Duration::days(self.session_days);
        self.sessions
            .create(&hash, user.user_id.0, expires_at.timestamp_millis())
            .await?;
        Ok((user, raw))
    }

    /// 由会话令牌明文取当前用户；令牌不存在或已过期返回 `None`。
    pub async fn user_for_token(&self, raw: &str) -> Result<Option<User>, ApiError> {
        Ok(self.sessions.find_user(&SessionToken::hash(raw)).await?)
    }

    /// 登出：软删除会话（不做物理删除）。幂等，会话不存在也算成功。
    pub async fn logout(&self, raw: &str) -> Result<(), ApiError> {
        Ok(self.sessions.revoke(&SessionToken::hash(raw)).await?)
    }

    fn is_allowed(&self, email: &str) -> bool {
        if self.allowed_emails.is_empty() {
            return true;
        }
        let email = email.to_ascii_lowercase();
        self.allowed_emails.contains(&email)
    }
}
