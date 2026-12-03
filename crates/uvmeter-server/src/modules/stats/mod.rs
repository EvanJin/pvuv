//! 统计查询域：看板用的概览、趋势、Top 页面、来源、流量质量及其明细（爬虫名字 · 被判原因 · 来源网络）。

pub mod breakdown;
pub mod controller;
pub mod domain;
pub mod service;
pub mod stats_repository;

use axum::Router;
use axum::routing::get;

use crate::http::state::AppState;
use crate::modules::stats::controller::StatsController;

/// 统计域的路由装配（挂在 `/api` 下）。
pub struct StatsModule;

impl StatsModule {
    pub fn router() -> Router<AppState> {
        Router::new()
            .route("/sites/{site_id}/stats/overview", get(StatsController::overview))
            .route("/sites/{site_id}/stats/daily", get(StatsController::daily))
            .route("/sites/{site_id}/stats/pages", get(StatsController::pages))
            .route("/sites/{site_id}/stats/sources", get(StatsController::sources))
            .route("/sites/{site_id}/stats/quality", get(StatsController::quality))
            .route("/sites/{site_id}/stats/breakdown", get(StatsController::breakdown))
    }
}
