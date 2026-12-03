use anyhow::Context;
use axum::Router;
use axum::routing::get;
use tokio::net::TcpListener;
use tower_http::trace::TraceLayer;
use tracing::info;
use uvmeter_infra::shutdown::ShutdownSignal;

use crate::http::error::ApiError;
use crate::http::health::HealthController;
use crate::http::state::AppState;
use crate::modules::auth::AuthModule;
use crate::modules::billing::BillingModule;
use crate::modules::site::SiteModule;
use crate::modules::stats::StatsModule;

/// HTTP 服务：装配各业务模块的路由并监听。
///
/// 所有接口挂在 `/api` 下：前端只打同源的 `/api`（生产由前端 Worker 原样转发到这里，dev 由 Vite 代理），
/// 不剥前缀，转发层就不用认识任何路径规则。
pub struct HttpServer;

impl HttpServer {
    pub fn router(state: AppState) -> Router {
        let api = Router::new()
            .route("/health", get(HealthController::check))
            .merge(AuthModule::router())
            .merge(BillingModule::router())
            .merge(SiteModule::router())
            .merge(StatsModule::router());
        Router::new()
            .nest("/api", api)
            .fallback(Self::not_found)
            .layer(TraceLayer::new_for_http())
            .with_state(state)
    }

    /// 监听直到收到退出信号；进行中的请求处理完再退出。
    pub async fn serve(state: AppState, listen: &str) -> anyhow::Result<()> {
        let listener = TcpListener::bind(listen)
            .await
            .with_context(|| format!("bind {listen}"))?;
        info!(%listen, "http server listening");
        axum::serve(listener, Self::router(state))
            .with_graceful_shutdown(ShutdownSignal::wait())
            .await
            .context("http server")
    }

    /// 未知路由也回信封，前端 http-client 不必区分「接口不存在」和别的失败形态。
    async fn not_found() -> ApiError {
        ApiError::business(404, "ERR_COMMON_NOT_FOUND", "Not found.")
    }
}
