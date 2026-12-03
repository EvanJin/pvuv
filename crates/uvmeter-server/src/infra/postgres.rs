use anyhow::Context;
use sea_orm::{ConnectOptions, Database, DatabaseConnection};
use sea_orm_migration::MigratorTrait;

use crate::config::PostgresConfig;
use crate::migration::Migrator;

/// PostgreSQL 连接与迁移（经 SeaORM，底层仍是 sqlx 的连接池）。
pub struct PostgresDatabase;

impl PostgresDatabase {
    pub async fn connect(config: &PostgresConfig) -> anyhow::Result<DatabaseConnection> {
        let mut options = ConnectOptions::new(config.url.clone());
        options
            .max_connections(config.max_connections)
            // sqlx 默认每条语句打一行 info 日志（含完整 SQL 与参数），消费端每批写入都会刷屏，
            // 参数里还有访客数据；排查时临时改成 true 即可
            .sqlx_logging(false);
        Database::connect(options).await.context("connect postgres")
    }

    /// 执行内嵌的迁移（`crate::migration`，编译进二进制，运行时不依赖文件）。已执行的自动跳过。
    pub async fn migrate(db: &DatabaseConnection) -> anyhow::Result<()> {
        Migrator::up(db, None).await.context("run postgres migrations")
    }
}
