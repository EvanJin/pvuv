use anyhow::Context;
use axum::Router;
use axum::routing::get;
use tokio::net::TcpListener;
use tower_http::trace::TraceLayer;
use tracing::info;

use crate::http::health::HealthController;
use crate::http::state::AppState;
use crate::infra::shutdown::ShutdownSignal;
use crate::modules::stats::StatsModule;

/// HTTP 服务：装配各业务模块的路由并监听。
pub struct HttpServer;

impl HttpServer {
    pub fn router(state: AppState) -> Router {
        Router::new()
            .route("/healthz", get(HealthController::check))
            .merge(StatsModule::router())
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
}
