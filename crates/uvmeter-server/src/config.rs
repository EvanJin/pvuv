use std::path::Path;

use anyhow::Context;
use config::{Config, Environment, File};
use serde::Deserialize;
use uvmeter_infra::google::GoogleConfig;
use uvmeter_infra::waffo::WaffoConfig;

/// 源站配置。来源优先级：环境变量 > 配置文件。
///
/// 密钥类字段（数据库密码、Cloudflare 令牌、Google client secret）只应通过环境变量注入，例如
/// `UVMETER_CLOUDFLARE__API_TOKEN`，不要写进提交到仓库的配置文件。
#[derive(Debug, Clone, Deserialize)]
pub struct AppConfig {
    #[serde(default)]
    pub server: ServerConfig,
    pub postgres: PostgresConfig,
    #[serde(default)]
    pub auth: AuthConfig,
    /// 不配时控制台的 Google 登录回业务错误，其余接口不受影响。
    #[serde(default)]
    pub google: Option<GoogleConfig>,
    /// consume 从真实队列拉取、站点配置同步边缘 KV 时需要；本地开发一般不配。
    #[serde(default)]
    pub cloudflare: Option<CloudflareConfig>,
    #[serde(default)]
    pub consume: ConsumeConfig,
    /// Waffo Pancake 收款（`UVMETER_WAFFO__MERCHANT_ID` / `__STORE_ID` / `__PRIVATE_KEY` / `__ENVIRONMENT`）。
    /// 不配时计费接口回「支付暂不可用」，套餐一律按免费档算，其余接口不受影响。
    #[serde(default)]
    pub waffo: Option<WaffoConfig>,
    #[serde(default)]
    pub billing: BillingConfig,
}

/// 计费开关（`UVMETER_BILLING__*`）。
#[derive(Debug, Clone, Deserialize)]
#[serde(default)]
pub struct BillingConfig {
    /// 免费内测（2026-12-04 产品负责人：「开关打开，目前所有的使用都免费……所有基于付费校验的逻辑暂时关闭；
    /// 开关关闭后，走原先设计的付费模式」）。打开时：不开收银台（结账回 40331）、`GET /api/billing/subscription` 带
    /// `free_beta: true` 且 `payable: false`，用量与站点数上限一律不拦（Phase 4 的上限实现必须先看它）。
    /// 已有订阅的取消 / 恢复、客户门户、账单、Waffo 回调照常 —— 那是用户已经付过的钱，不能因为内测就管不了。
    ///
    /// **全站只有这一个开关**：前端（定价页的内测横幅等）从 `GET /api/auth/me` 的 `free_beta` 读它，不另设构建期变量
    /// （2026-12-04「把后端配置的开关，通过用户信息接口返回，共用一个逻辑」），改了只需重新部署 backend。
    ///
    /// **缺省打开**：忘了配时宁可多送一段免费，也不在用户以为免费的时候拦下或收钱。关掉要显式设 `false`。
    pub free_beta: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(default)]
pub struct ServerConfig {
    pub listen: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct PostgresConfig {
    /// 线上是 Supabase：必须用 **session 模式**的连接串（pooler 的 5432 端口或直连），
    /// transaction 模式（6543）不支持 SeaORM（底层 sqlx）依赖的预处理语句。
    pub url: String,
    #[serde(default = "PostgresConfig::default_max_connections")]
    pub max_connections: u32,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(default)]
pub struct AuthConfig {
    /// 控制台地址，线上是 `https://uvmeter.ai`。OAuth 回调地址必须以它开头，防止把授权码换给别的站点。
    pub app_base_url: String,
    /// 会话 cookie 是否带 `Secure`。线上 https 必须为 true；本地 http 开发设 false，否则浏览器不存。
    pub cookie_secure: bool,
    /// 会话有效期（天）。
    pub session_days: i64,
}

#[derive(Debug, Clone, Deserialize)]
pub struct CloudflareConfig {
    pub account_id: String,
    /// 需要 Queues 读写与 Workers KV 写权限。
    pub api_token: String,
    /// 上报队列 ID（不是队列名），`wrangler queues info uvmeter-ingest` 可查。consume 角色需要。
    #[serde(default)]
    pub queue_id: Option<String>,
    /// 边缘 `SITE_CONFIG` KV 命名空间 ID。站点增改删时同步，不配则只写库（边缘会拒收该站点的上报）。
    #[serde(default)]
    pub site_config_kv_id: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(default)]
pub struct ConsumeConfig {
    /// 单次拉取条数，Cloudflare 上限 100。
    pub batch_size: u32,
    /// 拉取后的租约时长：超时未 ack 的消息会被重投，必须大于一批写库的最坏耗时。
    pub visibility_timeout_ms: u64,
    /// 队列为空或出错时的等待时间，避免空转打满 API 配额。
    pub idle_backoff_ms: u64,
}

impl AppConfig {
    /// 环境变量前缀，例如 `UVMETER_POSTGRES__URL`。
    const ENV_PREFIX: &'static str = "UVMETER";

    pub fn load(path: &Path) -> anyhow::Result<Self> {
        let mut config: Self = Config::builder()
            .add_source(File::from(path).required(false))
            .add_source(
                Environment::with_prefix(Self::ENV_PREFIX)
                    .prefix_separator("_")
                    .separator("__"),
            )
            .build()
            .and_then(Config::try_deserialize)
            .with_context(|| format!("load config from {} and UVMETER_* env", path.display()))?;
        config.server.apply_platform_port();
        Ok(config)
    }
}

impl ServerConfig {
    /// Railway 等平台通过 `PORT` 注入监听端口；显式配了 `UVMETER_SERVER__LISTEN` 时以它为准。
    fn apply_platform_port(&mut self) {
        if std::env::var_os("UVMETER_SERVER__LISTEN").is_some() {
            return;
        }
        let Ok(port) = std::env::var("PORT") else {
            return;
        };
        self.listen = format!("0.0.0.0:{port}");
    }
}

impl Default for ServerConfig {
    fn default() -> Self {
        Self {
            listen: "0.0.0.0:15200".to_owned(),
        }
    }
}

impl PostgresConfig {
    /// 默认连接池大小。Supabase 免费档的 session pooler 连接上限较低，serve 与 consume 同进程时 10 足够。
    fn default_max_connections() -> u32 {
        10
    }
}

impl Default for AuthConfig {
    fn default() -> Self {
        Self {
            app_base_url: "http://localhost:5393".to_owned(),
            cookie_secure: true,
            session_days: 30,
        }
    }
}

impl Default for BillingConfig {
    fn default() -> Self {
        Self { free_beta: true }
    }
}

impl Default for ConsumeConfig {
    fn default() -> Self {
        Self {
            batch_size: 100,
            visibility_timeout_ms: 60_000,
            idle_backoff_ms: 1_000,
        }
    }
}
