use axum::extract::{Path, State};

use crate::http::envelope::ApiOk;
use crate::http::error::ApiError;
use crate::http::extract::ApiJson;
use crate::http::state::AppState;
use crate::modules::auth::current_user::CurrentUser;
use crate::modules::site::domain::{Site, SiteDeleted, SiteInput};

/// 站点接口（挂在 `/api` 下，全部需要登录）。
pub struct SiteController;

impl SiteController {
    /// `GET /api/sites`
    pub async fn list(State(state): State<AppState>, CurrentUser(user): CurrentUser) -> Result<ApiOk<Vec<Site>>, ApiError> {
        Ok(ApiOk(state.sites.list(&user).await?))
    }

    /// `POST /api/sites`
    pub async fn create(
        State(state): State<AppState>,
        CurrentUser(user): CurrentUser,
        ApiJson(input): ApiJson<SiteInput>,
    ) -> Result<ApiOk<Site>, ApiError> {
        Ok(ApiOk(state.sites.create(&user, input).await?))
    }

    /// `GET /api/sites/{site_id}`
    pub async fn get(
        State(state): State<AppState>,
        CurrentUser(user): CurrentUser,
        Path(site_id): Path<String>,
    ) -> Result<ApiOk<Site>, ApiError> {
        Ok(ApiOk(state.sites.require_owned(&user, &site_id).await?))
    }

    /// `PATCH /api/sites/{site_id}`
    pub async fn update(
        State(state): State<AppState>,
        CurrentUser(user): CurrentUser,
        Path(site_id): Path<String>,
        ApiJson(input): ApiJson<SiteInput>,
    ) -> Result<ApiOk<Site>, ApiError> {
        Ok(ApiOk(state.sites.update(&user, &site_id, input).await?))
    }

    /// `DELETE /api/sites/{site_id}`
    pub async fn delete(
        State(state): State<AppState>,
        CurrentUser(user): CurrentUser,
        Path(site_id): Path<String>,
    ) -> Result<ApiOk<SiteDeleted>, ApiError> {
        state.sites.delete(&user, &site_id).await?;
        Ok(ApiOk(SiteDeleted { site_id }))
    }
}
