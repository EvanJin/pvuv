use axum::extract::State;
use sea_orm::DatabaseConnection;
use serde::Serialize;

use crate::http::envelope::ApiOk;
use crate::http::state::AppState;

/// 健康检查：进程在跑 + 数据库连得上。
#[derive(Debug, Clone)]
pub struct HealthProbe {
    db: DatabaseConnection,
}

/// 健康检查响应。`db = false` 表示进程活着但连不上库（`make health` 看的就是它）。
#[derive(Debug, Serialize)]
pub struct HealthView {
    pub status: &'static str,
    pub db: bool,
}

/// 健康检查接口。
pub struct HealthController;

impl HealthProbe {
    pub fn new(db: DatabaseConnection) -> Self {
        Self { db }
    }

    pub async fn check(&self) -> HealthView {
        let db = self.db.ping().await.is_ok();
        HealthView { status: "ok", db }
    }
}

impl HealthController {
    /// `GET /api/health`：恒为成功信封；平台探活只看 HTTP 200，库是否可用看 body 的 `db`。
    pub async fn check(State(state): State<AppState>) -> ApiOk<HealthView> {
        ApiOk(state.health.check().await)
    }
}
