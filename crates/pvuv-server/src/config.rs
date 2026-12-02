use std::path::Path;

use anyhow::Context;
use config::{Config, Environment, File};
use serde::Deserialize;

/// 源站配置。来源优先级：环境变量 > 配置文件。
///
/// 密钥类字段（数据库密码、Cloudflare 令牌）只应通过环境变量注入，例如
/// `PVUV_CLOUDFLARE__API_TOKEN`，不要写进提交到仓库的配置文件。
#[derive(Debug, Clone, Deserialize)]
pub struct AppConfig {
    #[serde(default)]
    pub server: ServerConfig,
    pub postgres: PostgresConfig,
    /// 只有 consume 角色从真实队列拉取时才需要。
    #[serde(default)]
    pub cloudflare: Option<CloudflareConfig>,
    #[serde(default)]
    pub consume: ConsumeConfig,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(default)]
pub struct ServerConfig {
    pub listen: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct PostgresConfig {
    pub url: String,
    #[serde(default = "PostgresConfig::default_max_connections")]
    pub max_connections: u32,
}

#[derive(Debug, Clone, Deserialize)]
pub struct CloudflareConfig {
    pub account_id: String,
    /// 需要 Queues 读写权限。
    pub api_token: String,
    /// 队列 ID（不是队列名），`wrangler queues info pvuv-ingest` 可查。
    pub queue_id: String,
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
    /// 环境变量前缀，例如 `PVUV_POSTGRES__URL`。
    const ENV_PREFIX: &'static str = "PVUV";

    pub fn load(path: &Path) -> anyhow::Result<Self> {
        Config::builder()
            .add_source(File::from(path).required(false))
            .add_source(
                Environment::with_prefix(Self::ENV_PREFIX)
                    .prefix_separator("_")
                    .separator("__"),
            )
            .build()
            .and_then(Config::try_deserialize)
            .with_context(|| format!("load config from {} and PVUV_* env", path.display()))
    }
}

impl Default for ServerConfig {
    fn default() -> Self {
        Self {
            listen: "0.0.0.0:8080".to_owned(),
        }
    }
}

impl PostgresConfig {
    /// 默认连接池大小：serve 与 consume 同进程时也够用，单库连接上限通常是 100。
    fn default_max_connections() -> u32 {
        10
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
