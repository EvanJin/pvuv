use axum::extract::FromRequestParts;
use axum::http::request::Parts;
use axum_extra::extract::CookieJar;

use crate::http::error::ApiError;
use crate::http::state::AppState;
use crate::modules::auth::domain::User;
use crate::modules::auth::session_cookie::SessionCookie;

/// 需要登录的 handler 声明这个参数即可：取不到有效会话时直接回 401 信封，handler 不会被调用。
///
/// 判断放在提取器里而不是各 handler 开头：「有没有登录」只依赖 cookie 与会话表，与具体接口无关。
pub struct CurrentUser(pub User);

impl FromRequestParts<AppState> for CurrentUser {
    type Rejection = ApiError;

    async fn from_request_parts(parts: &mut Parts, state: &AppState) -> Result<Self, Self::Rejection> {
        let jar = CookieJar::from_headers(&parts.headers);
        let Some(token) = SessionCookie::read(&jar) else {
            return Err(ApiError::Unauthenticated);
        };
        match state.auth.user_for_token(&token).await? {
            Some(user) => Ok(Self(user)),
            None => Err(ApiError::Unauthenticated),
        }
    }
}
