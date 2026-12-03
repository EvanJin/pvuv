use crate::http::health::HealthProbe;
use crate::modules::auth::service::AuthService;
use crate::modules::auth::session_cookie::SessionCookie;
use crate::modules::billing::checkout_service::CheckoutService;
use crate::modules::billing::payment_event_service::PaymentEventService;
use crate::modules::billing::subscription_service::SubscriptionService;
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
    /// 计费：结账、我的订阅、Waffo 回调。
    pub checkout: CheckoutService,
    pub subscription: SubscriptionService,
    pub payment_events: PaymentEventService,
}
