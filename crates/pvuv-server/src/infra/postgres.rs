use anyhow::Context;
use sqlx::PgPool;
use sqlx::postgres::PgPoolOptions;

use crate::config::PostgresConfig;

/// PostgreSQL 连接与迁移。
pub struct PostgresDatabase;

impl PostgresDatabase {
    pub async fn connect(config: &PostgresConfig) -> anyhow::Result<PgPool> {
        PgPoolOptions::new()
            .max_connections(config.max_connections)
            .connect(&config.url)
            .await
            .context("connect postgres")
    }

    /// 执行内嵌的迁移脚本（编译期打包 `migrations/postgres`，运行时不依赖文件）。
    pub async fn migrate(pool: &PgPool) -> anyhow::Result<()> {
        sqlx::migrate!("../../migrations/postgres")
            .run(pool)
            .await
            .context("run postgres migrations")
    }
}
