//! 统计查询域：看板用的 PV/UV 等聚合。

pub mod controller;
pub mod domain;
pub mod repository;
pub mod service;

use axum::Router;
use axum::routing::get;

use crate::http::state::AppState;
use crate::modules::stats::controller::StatsController;

/// 统计域的路由装配。
pub struct StatsModule;

impl StatsModule {
    pub fn router() -> Router<AppState> {
        Router::new().route("/v1/sites/{site_id}/overview", get(StatsController::overview))
    }
}
