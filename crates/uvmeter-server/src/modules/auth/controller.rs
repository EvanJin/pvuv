use axum::extract::State;
use axum_extra::extract::CookieJar;

use crate::http::envelope::ApiOk;
use crate::http::error::ApiError;
use crate::http::extract::ApiJson;
use crate::http::state::AppState;
use crate::modules::auth::current_user::CurrentUser;
use crate::modules::auth::domain::{GoogleLoginRequest, LogoutView, SessionView, User};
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
        Ok((jar, ApiOk(AuthController::session(&state, Some(user)))))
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

    /// `GET /api/auth/me`：免登录。访客回 `user: null`（2026-12-04 起，原来回 401），这样公开页的访客也拿得到 `free_beta`。
    pub async fn me(State(state): State<AppState>, user: Option<CurrentUser>) -> ApiOk<SessionView> {
        ApiOk(AuthController::session(&state, user.map(|CurrentUser(user)| user)))
    }

    /// 登录态响应：内测开关只从计费域取一次，两个接口共用。
    fn session(state: &AppState, user: Option<User>) -> SessionView {
        SessionView {
            user,
            free_beta: state.subscription.free_beta(),
        }
    }
}
