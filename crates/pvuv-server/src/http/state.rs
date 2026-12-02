use crate::modules::stats::service::StatsService;

/// 注入给 handler 的共享状态。各服务内部只持有连接池（引用计数），整体 clone 很便宜。
#[derive(Debug, Clone)]
pub struct AppState {
    pub stats: StatsService,
}
