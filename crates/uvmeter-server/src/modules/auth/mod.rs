//! 控制台登录：Google OAuth 授权码流程 + 不透明会话令牌（HttpOnly cookie）。
//!
//! 与 meme 的差异（照抄行为、不照抄组织方式）：meme 是 JWT access（30 分钟）+ 每次轮换的 refresh（30 天）两个 cookie，
//! 前端靠会话恢复静默刷新。这里只有一个不透明会话令牌，库里存哈希、每次请求查一次库：控制台请求量小，
//! 换来登出/封号立即生效，也省掉 refresh 轮换与前端的会话恢复逻辑（前端用 `NoSessionRecovery`）。

pub mod controller;
pub mod current_user;
pub mod domain;
pub mod error;
pub mod service;
pub mod session_cookie;
pub mod session_repository;
pub mod session_token;
pub mod user_repository;

use axum::Router;
use axum::routing::{get, post};

use crate::http::state::AppState;
use crate::modules::auth::controller::AuthController;

/// 登录域的路由装配（挂在 `/api` 下）。
pub struct AuthModule;

impl AuthModule {
    pub fn router() -> Router<AppState> {
        Router::new()
            .route("/auth/google", post(AuthController::google))
            .route("/auth/logout", post(AuthController::logout))
            .route("/auth/me", get(AuthController::me))
    }
}
