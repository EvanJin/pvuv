use axum::extract::{Path, State};

use crate::http::envelope::ApiOk;
use crate::http::error::ApiError;
use crate::http::extract::ApiQuery;
use crate::http::state::AppState;
use crate::modules::auth::current_user::CurrentUser;
use crate::modules::stats::domain::{DailyPoint, ExclusionBreakdown, Overview, PageRow, QualityRow, SourceRow, StatsQuery};

/// 看板接口（挂在 `/api` 下，需要登录且站点属于当前账号）。查询参数统一 `?period_days=7`。
pub struct StatsController;

impl StatsController {
    /// `GET /api/sites/{site_id}/stats/overview`
    pub async fn overview(
        State(state): State<AppState>,
        CurrentUser(user): CurrentUser,
        Path(site_id): Path<String>,
        ApiQuery(query): ApiQuery<StatsQuery>,
    ) -> Result<ApiOk<Overview>, ApiError> {
        Ok(ApiOk(state.stats.overview(&user, &site_id, &query).await?))
    }

    /// `GET /api/sites/{site_id}/stats/daily`
    pub async fn daily(
        State(state): State<AppState>,
        CurrentUser(user): CurrentUser,
        Path(site_id): Path<String>,
        ApiQuery(query): ApiQuery<StatsQuery>,
    ) -> Result<ApiOk<Vec<DailyPoint>>, ApiError> {
        Ok(ApiOk(state.stats.daily(&user, &site_id, &query).await?))
    }

    /// `GET /api/sites/{site_id}/stats/pages`
    pub async fn pages(
        State(state): State<AppState>,
        CurrentUser(user): CurrentUser,
        Path(site_id): Path<String>,
        ApiQuery(query): ApiQuery<StatsQuery>,
    ) -> Result<ApiOk<Vec<PageRow>>, ApiError> {
        Ok(ApiOk(state.stats.pages(&user, &site_id, &query).await?))
    }

    /// `GET /api/sites/{site_id}/stats/sources`
    pub async fn sources(
        State(state): State<AppState>,
        CurrentUser(user): CurrentUser,
        Path(site_id): Path<String>,
        ApiQuery(query): ApiQuery<StatsQuery>,
    ) -> Result<ApiOk<Vec<SourceRow>>, ApiError> {
        Ok(ApiOk(state.stats.sources(&user, &site_id, &query).await?))
    }

    /// `GET /api/sites/{site_id}/stats/quality`
    pub async fn quality(
        State(state): State<AppState>,
        CurrentUser(user): CurrentUser,
        Path(site_id): Path<String>,
        ApiQuery(query): ApiQuery<StatsQuery>,
    ) -> Result<ApiOk<Vec<QualityRow>>, ApiError> {
        Ok(ApiOk(state.stats.quality(&user, &site_id, &query).await?))
    }

    /// `GET /api/sites/{site_id}/stats/breakdown`：被排除流量的明细（爬虫名字 · 被判原因 · 来源网络）。
    pub async fn breakdown(
        State(state): State<AppState>,
        CurrentUser(user): CurrentUser,
        Path(site_id): Path<String>,
        ApiQuery(query): ApiQuery<StatsQuery>,
    ) -> Result<ApiOk<ExclusionBreakdown>, ApiError> {
        Ok(ApiOk(state.stats.breakdown(&user, &site_id, &query).await?))
    }
}
