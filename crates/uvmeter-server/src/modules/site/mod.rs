//! 站点域：增删改查，以及把站点配置同步到边缘 KV。

pub mod controller;
pub mod domain;
pub mod edge_publisher;
pub mod error;
pub mod service;
pub mod site_repository;

use axum::Router;
use axum::routing::get;

use crate::http::state::AppState;
use crate::modules::site::controller::SiteController;

/// 站点域的路由装配（挂在 `/api` 下）。
pub struct SiteModule;

impl SiteModule {
    pub fn router() -> Router<AppState> {
        Router::new()
            .route("/sites", get(SiteController::list).post(SiteController::create))
            .route(
                "/sites/{site_id}",
                get(SiteController::get)
                    .patch(SiteController::update)
                    .delete(SiteController::delete),
            )
    }
}
