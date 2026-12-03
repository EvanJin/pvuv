use axum::extract::State;
use axum_extra::extract::CookieJar;

use crate::http::envelope::ApiOk;
use crate::http::error::ApiError;
use crate::http::extract::ApiJson;
use crate::http::state::AppState;
use crate::modules::auth::current_user::CurrentUser;
use crate::modules::auth::domain::{GoogleLoginRequest, LogoutView, SessionView};
use crate::modules::auth::session_cookie::SessionCookie;

/// 登录接口（挂在 `/api` 下）。
pub struct AuthController;

impl AuthController {
    /// `POST /api/auth/google`：授权码换会话，会话令牌只通过 `Set-Cookie` 下发。
    pub async fn google(
        State(state): State<AppState>,
        jar: CookieJar,
        ApiJson(request): ApiJson<GoogleLoginRequest>,
    ) -> Result<(CookieJar, ApiOk<SessionView>), ApiError> {
        let (user, token) = state.auth.login_with_google(&request).await?;
        let jar = jar.add(state.session_cookie.issue(token));
        Ok((jar, ApiOk(SessionView { user })))
    }

    /// `POST /api/auth/logout`：免登录（过期会话也要能登出），幂等。
    pub async fn logout(
        State(state): State<AppState>,
        jar: CookieJar,
    ) -> Result<(CookieJar, ApiOk<LogoutView>), ApiError> {
        if let Some(token) = SessionCookie::read(&jar) {
            state.auth.logout(&token).await?;
        }
        let jar = jar.add(state.session_cookie.cleared());
        Ok((jar, ApiOk(LogoutView { logged_out: true })))
    }

    /// `GET /api/auth/me`：未登录回 401 信封（由 [`CurrentUser`] 提取器给出）。
    pub async fn me(CurrentUser(user): CurrentUser) -> ApiOk<SessionView> {
        ApiOk(SessionView { user })
    }
}
