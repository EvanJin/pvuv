use std::path::Path;
use std::time::Duration;

use anyhow::Context;
use clap::Parser;
use sqlx::PgPool;
use tracing_subscriber::EnvFilter;

use crate::cli::{Cli, Command};
use crate::config::AppConfig;
use crate::http::health::HealthProbe;
use crate::http::server::HttpServer;
use crate::http::state::AppState;
use crate::infra::cloudflare::api_client::CloudflareApiClient;
use crate::infra::cloudflare::kv::KvNamespaceClient;
use crate::infra::cloudflare::queue_pull::QueuePullClient;
use crate::infra::google::GoogleOAuthClient;
use crate::infra::postgres::PostgresDatabase;
use crate::infra::shutdown::ShutdownSignal;
use crate::modules::auth::repository::{SessionRepository, UserRepository};
use crate::modules::auth::service::AuthService;
use crate::modules::auth::session_cookie::SessionCookie;
use crate::modules::event::consumer::EventConsumer;
use crate::modules::event::partition::EventPartitionMaintainer;
use crate::modules::event::repository::PgEventStore;
use crate::modules::event::source::{CfQueueSource, FileSource};
use crate::modules::site::edge_publisher::SiteEdgePublisher;
use crate::modules::site::repository::SiteRepository;
use crate::modules::site::service::SiteService;
use crate::modules::stats::repository::StatsRepository;
use crate::modules::stats::service::StatsService;

/// 组装根：读配置、建连接、按子命令启动对应角色。所有依赖在这里手动注入，不用容器。
pub struct App {
    config: AppConfig,
    pool: PgPool,
}

impl App {
    /// 未设置 `RUST_LOG` 时的默认日志级别；sqlx 每条语句都会打 info，压到 warn。
    const DEFAULT_LOG_FILTER: &'static str = "info,sqlx=warn";

    pub async fn run() -> anyhow::Result<()> {
        let cli = Cli::parse();
        Self::init_tracing();
        let config = AppConfig::load(&cli.config)?;
        let pool = PostgresDatabase::connect(&config.postgres).await?;
        let app = Self { config, pool };

        match cli.command {
            Command::Migrate => app.migrate().await,
            Command::Serve => app.serve().await,
            Command::Consume { from_file } => app.consume(from_file.as_deref()).await,
            Command::All => {
                app.migrate().await?;
                tokio::try_join!(app.serve(), app.consume(None))?;
                Ok(())
            }
        }
    }

    fn init_tracing() {
        let filter = EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new(Self::DEFAULT_LOG_FILTER));
        tracing_subscriber::fmt().with_env_filter(filter).init();
    }

    async fn migrate(&self) -> anyhow::Result<()> {
        PostgresDatabase::migrate(&self.pool).await?;
        EventPartitionMaintainer::new(self.pool.clone()).ensure().await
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
            UserRepository::new(self.pool.clone()),
            SessionRepository::new(self.pool.clone()),
            auth_config,
        );
        let sites = SiteService::new(SiteRepository::new(self.pool.clone()), self.site_edge_publisher()?);
        let stats = StatsService::new(sites.clone(), StatsRepository::new(self.pool.clone()));
        Ok(AppState {
            health: HealthProbe::new(self.pool.clone()),
            auth,
            session_cookie: SessionCookie::new(auth_config.cookie_secure, auth_config.session_days),
            sites,
            stats,
        })
    }

    /// 配了 Cloudflare 账号与 `SITE_CONFIG` 命名空间才同步边缘；否则只写库（本地开发）。
    fn site_edge_publisher(&self) -> anyhow::Result<SiteEdgePublisher> {
        let Some(cloudflare) = &self.config.cloudflare else {
            return Ok(SiteEdgePublisher::new(None));
        };
        let Some(namespace_id) = &cloudflare.site_config_kv_id else {
            return Ok(SiteEdgePublisher::new(None));
        };
        let kv = KvNamespaceClient::new(CloudflareApiClient::new(cloudflare)?, namespace_id.clone());
        Ok(SiteEdgePublisher::new(Some(kv)))
    }

    /// 消费角色。启动时先确保分区存在，之后后台定期巡检。
    async fn consume(&self, from_file: Option<&Path>) -> anyhow::Result<()> {
        let maintainer = EventPartitionMaintainer::new(self.pool.clone());
        maintainer.ensure().await?;
        maintainer.spawn_periodic();

        let consume = &self.config.consume;
        let store = PgEventStore::new(self.pool.clone());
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
        let client = QueuePullClient::new(CloudflareApiClient::new(cloudflare)?, queue_id);
        let consumer = EventConsumer::new(CfQueueSource::new(client, consume.clone()), store, backoff);
        // 直接取消消费 future 是安全的：未 ack 的消息会重投，主键去重保证不重复落库。
        tokio::select! {
            result = consumer.run() => result,
            () = ShutdownSignal::wait() => Ok(()),
        }
    }
}
