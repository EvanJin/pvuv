use axum::Json;
use axum::extract::{Path, Query, State};

use crate::http::error::ApiError;
use crate::http::state::AppState;
use crate::modules::stats::domain::{Overview, OverviewQuery};

/// 统计查询接口。handler 写成关联函数，路由里以 `StatsController::overview` 引用。
pub struct StatsController;

impl StatsController {
    /// `GET /v1/sites/{site_id}/overview?period_days=7`
    pub async fn overview(
        State(state): State<AppState>,
        Path(site_id): Path<String>,
        Query(query): Query<OverviewQuery>,
    ) -> Result<Json<Overview>, ApiError> {
        let overview = state.stats.overview(&site_id, &query).await?;
        Ok(Json(overview))
    }
}
