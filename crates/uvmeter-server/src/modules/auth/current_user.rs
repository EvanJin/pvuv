use axum::extract::{FromRequestParts, OptionalFromRequestParts};
use axum::http::request::Parts;
use axum_extra::extract::CookieJar;

use crate::http::error::ApiError;
use crate::http::state::AppState;
use crate::modules::auth::domain::User;
use crate::modules::auth::session_cookie::SessionCookie;

/// 需要登录的 handler 声明这个参数即可：取不到有效会话时直接回 401 信封，handler 不会被调用。
///
/// 判断放在提取器里而不是各 handler 开头：「有没有登录」只依赖 cookie 与会话表，与具体接口无关。
/// 访客也能调的接口（`GET /api/auth/me`）声明 `Option<CurrentUser>`：没登录是 `None` 而不是 401。
pub struct CurrentUser(pub User);

impl CurrentUser {
    /// 由 cookie 认出当前用户：没 cookie、令牌不存在或已过期都是 `None`；只有查库失败才是错误。
    async fn resolve(parts: &Parts, state: &AppState) -> Result<Option<Self>, ApiError> {
        let jar = CookieJar::from_headers(&parts.headers);
        let Some(token) = SessionCookie::read(&jar) else {
            return Ok(None);
        };
        Ok(state.auth.user_for_token(&token).await?.map(Self))
    }
}

impl FromRequestParts<AppState> for CurrentUser {
    type Rejection = ApiError;

    async fn from_request_parts(parts: &mut Parts, state: &AppState) -> Result<Self, Self::Rejection> {
        Self::resolve(parts, state).await?.ok_or(ApiError::Unauthenticated)
    }
}

impl OptionalFromRequestParts<AppState> for CurrentUser {
    type Rejection = ApiError;

    async fn from_request_parts(parts: &mut Parts, state: &AppState) -> Result<Option<Self>, Self::Rejection> {
        Self::resolve(parts, state).await
    }
}
