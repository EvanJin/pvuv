use crate::http::health::HealthProbe;
use crate::modules::auth::service::AuthService;
use crate::modules::auth::session_cookie::SessionCookie;
use crate::modules::site::service::SiteService;
use crate::modules::stats::service::StatsService;

/// 注入给 handler 的共享状态。各服务内部只持有连接池与 HTTP 客户端（都是引用计数），整体 clone 很便宜。
#[derive(Debug, Clone)]
pub struct AppState {
    pub health: HealthProbe,
    pub auth: AuthService,
    pub session_cookie: SessionCookie,
    pub sites: SiteService,
    pub stats: StatsService,
}
