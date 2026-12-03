use std::path::Path;
use std::time::Duration;

use anyhow::Context;
use clap::Parser;
use sea_orm::DatabaseConnection;
use tracing_subscriber::EnvFilter;
use uvmeter_infra::cloudflare::api_client::CloudflareApiClient;
use uvmeter_infra::cloudflare::kv::KvNamespaceClient;
use uvmeter_infra::cloudflare::queue_pull::QueuePullClient;
use uvmeter_infra::google::GoogleOAuthClient;
use uvmeter_infra::shutdown::ShutdownSignal;
use uvmeter_infra::snowflake::SnowflakeGenerator;

use crate::cli::{Cli, Command};
use crate::config::AppConfig;
use crate::http::health::HealthProbe;
use crate::http::server::HttpServer;
use crate::http::state::AppState;
use crate::infra::postgres::PostgresDatabase;
use crate::modules::auth::service::AuthService;
use crate::modules::auth::session_cookie::SessionCookie;
use crate::modules::auth::session_repository::SessionRepository;
use crate::modules::auth::user_repository::UserRepository;
use crate::modules::billing::catalog_sync::{CatalogSyncOptions, WaffoCatalogSync};
use crate::modules::billing::checkout_repository::CheckoutRepository;
use crate::modules::billing::checkout_service::CheckoutService;
use crate::modules::billing::gateway::WaffoGateway;
use crate::modules::billing::payment_event_service::PaymentEventService;
use crate::modules::billing::payment_repository::PaymentRepository;
use crate::modules::billing::price_repository::PriceRepository;
use crate::modules::billing::subscription_repository::SubscriptionRepository;
use crate::modules::billing::subscription_service::SubscriptionService;
use crate::modules::event::consumer::EventConsumer;
use crate::modules::event::event_repository::PgEventStore;
use crate::modules::event::partition::EventPartitionMaintainer;
use crate::modules::event::source::{CfQueueSource, FileSource};
use crate::modules::site::edge_publisher::SiteEdgePublisher;
use crate::modules::site::service::SiteService;
use crate::modules::site::site_repository::SiteRepository;
use crate::modules::stats::service::StatsService;
use crate::modules::stats::stats_repository::StatsRepository;

/// 组装根：读配置、建连接、按子命令启动对应角色。所有依赖在这里手动注入，不用容器。
pub struct App {
    config: AppConfig,
    db: DatabaseConnection,
    /// 整个进程共用一个发号器（克隆共享状态），`serve` 与 `consume` 同进程时也不会发出重复 ID。
    ids: SnowflakeGenerator,
}

impl App {
    /// 未设置 `RUST_LOG` 时的默认日志级别。SeaORM / sqlx 的语句日志已在连接上关掉，这里再压一道防漏。
    const DEFAULT_LOG_FILTER: &'static str = "info,sqlx=warn,sea_orm=warn,sea_orm_migration=info";

    pub async fn run() -> anyhow::Result<()> {
        let cli = Cli::parse();
        Self::init_tracing();
        let config = AppConfig::load(&cli.config)?;
        let db = PostgresDatabase::connect(&config.postgres).await?;
        let ids = SnowflakeGenerator::for_this_machine()?;
        let app = Self { config, db, ids };

        match cli.command {
            Command::Migrate => app.migrate().await,
            Command::Serve => app.serve().await,
            Command::Consume { from_file } => app.consume(from_file.as_deref()).await,
            Command::All => {
                app.migrate().await?;
                tokio::try_join!(app.serve(), app.consume(None))?;
                Ok(())
            }
            Command::WaffoCatalog {
                apply,
                publish,
                yes,
                webhook_url,
            } => {
                let options = CatalogSyncOptions {
                    apply,
                    publish,
                    yes,
                    webhook_url,
                };
                app.waffo_catalog(&options).await
            }
        }
    }

    fn init_tracing() {
        let filter = EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new(Self::DEFAULT_LOG_FILTER));
        tracing_subscriber::fmt().with_env_filter(filter).init();
    }

    async fn migrate(&self) -> anyhow::Result<()> {
        PostgresDatabase::migrate(&self.db).await?;
        EventPartitionMaintainer::new(self.db.clone()).ensure().await
    }

    async fn serve(&self) -> anyhow::Result<()> {
        let state = self.app_state()?;
        HttpServer::serve(state, &self.config.server.listen).await
    }

    /// 装配 HTTP 角色用到的全部服务。
    fn app_state(&self) -> anyhow::Result<AppState> {
        let auth_config = &self.config.auth;
        let google = self.config.google.as_ref().map(GoogleOAuthClient::new).transpose()?;
        let auth = AuthService::new(
            google,
            UserRepository::new(self.db.clone(), self.ids.clone()),
            SessionRepository::new(self.db.clone(), self.ids.clone()),
            auth_config,
        );
        let sites = SiteService::new(
            SiteRepository::new(self.db.clone(), self.ids.clone()),
            self.site_edge_publisher()?,
        );
        let stats = StatsService::new(sites.clone(), StatsRepository::new(self.db.clone()));
        let waffo = self.waffo_gateway()?;
        let subscriptions = SubscriptionRepository::new(self.db.clone(), self.ids.clone());
        let prices = PriceRepository::new(self.db.clone(), self.ids.clone());
        let payments = PaymentRepository::new(self.db.clone(), self.ids.clone());
        let checkouts = CheckoutRepository::new(self.db.clone());
        Ok(AppState {
            health: HealthProbe::new(self.db.clone()),
            auth,
            session_cookie: SessionCookie::new(auth_config.cookie_secure, auth_config.session_days),
            sites,
            stats,
            checkout: CheckoutService::new(
                waffo.clone(),
                prices.clone(),
                subscriptions.clone(),
                checkouts.clone(),
                self.ids.clone(),
                &auth_config.app_base_url,
            ),
            subscription: SubscriptionService::new(waffo.clone(), subscriptions.clone(), prices, payments.clone()),
            payment_events: PaymentEventService::new(waffo, subscriptions, checkouts, payments),
        })
    }

    /// 配了 `[waffo]` 才接收款；没配时计费接口回「支付暂不可用」、回调回 503，套餐一律按免费档算。
    /// 私钥格式不对直接启动失败：带着坏密钥跑起来，要到第一个用户点「订阅」才发现。
    fn waffo_gateway(&self) -> anyhow::Result<Option<WaffoGateway>> {
        self.config.waffo.as_ref().map(WaffoGateway::new).transpose()
    }

    /// `uvmeter waffo-catalog`：同步 Waffo 商品目录（见 `WaffoCatalogSync`）。
    async fn waffo_catalog(&self, options: &CatalogSyncOptions) -> anyhow::Result<()> {
        let gateway = self
            .waffo_gateway()?
            .context("waffo-catalog requires [waffo] config (UVMETER_WAFFO__MERCHANT_ID / __STORE_ID / __PRIVATE_KEY)")?;
        let prices = PriceRepository::new(self.db.clone(), self.ids.clone());
        WaffoCatalogSync::new(gateway, prices).run(options).await
    }

    /// 配了 Cloudflare 账号与 `SITE_CONFIG` 命名空间才同步边缘；否则只写库（本地开发）。
    fn site_edge_publisher(&self) -> anyhow::Result<SiteEdgePublisher> {
        let Some(cloudflare) = &self.config.cloudflare else {
            return Ok(SiteEdgePublisher::new(None));
        };
        let Some(namespace_id) = &cloudflare.site_config_kv_id else {
            return Ok(SiteEdgePublisher::new(None));
        };
        let api = CloudflareApiClient::new(&cloudflare.account_id, &cloudflare.api_token)?;
        let kv = KvNamespaceClient::new(api, namespace_id.clone());
        Ok(SiteEdgePublisher::new(Some(kv)))
    }

    /// 消费角色。启动时先确保分区存在，之后后台定期巡检。
    async fn consume(&self, from_file: Option<&Path>) -> anyhow::Result<()> {
        let maintainer = EventPartitionMaintainer::new(self.db.clone());
        maintainer.ensure().await?;
        maintainer.spawn_periodic();

        let consume = &self.config.consume;
        let store = PgEventStore::new(self.db.clone(), self.ids.clone());
        let backoff = Duration::from_millis(consume.idle_backoff_ms);

        // 文件源读完即退出，不需要等退出信号。
        if let Some(path) = from_file {
            let source = FileSource::open(path, consume.batch_size).await?;
            return EventConsumer::new(source, store, backoff).run().await;
        }

        let cloudflare = self
            .config
            .cloudflare
            .as_ref()
            .context("consuming from the queue requires [cloudflare] config (or pass --from-file)")?;
        let queue_id = cloudflare
            .queue_id
            .clone()
            .context("consuming from the queue requires cloudflare.queue_id")?;
        let api = CloudflareApiClient::new(&cloudflare.account_id, &cloudflare.api_token)?;
        let client = QueuePullClient::new(api, queue_id);
        let consumer = EventConsumer::new(CfQueueSource::new(client, consume.clone()), store, backoff);
        // 直接取消消费 future 是安全的：未 ack 的消息会重投，主键去重保证不重复落库。
        tokio::select! {
            result = consumer.run() => result,
            () = ShutdownSignal::wait() => Ok(()),
        }
    }
}
