//! 数据库迁移（sea-orm-migration）。`uvmeter migrate` 与 `uvmeter all` 启动时执行，已执行的自动跳过。
//!
//! 2026-12-03 从 sqlx 的 `migrations/postgres/*.sql` 换过来时，原来的 0001–0003 合成了一个初始迁移
//! （产品还没上线、没有线上库，用户确认可以重建；见 docs/adr/0002-seaorm.md）。之后改表一律**新增**迁移，
//! 不改已有的：已执行的迁移改了不会再跑，线上与本地就对不上了。

mod m20261203_000001_init;
mod m20261204_000001_billing;

use sea_orm_migration::prelude::*;

/// 迁移清单。
pub struct Migrator;

#[async_trait::async_trait]
impl MigratorTrait for Migrator {
    fn migrations() -> Vec<Box<dyn MigrationTrait>> {
        vec![
            Box::new(m20261203_000001_init::Migration),
            Box::new(m20261204_000001_billing::Migration),
        ]
    }

    /// 执行记录表也遵守 `t_` 前缀（默认是 `seaql_migrations`）。
    fn migration_table_name() -> DynIden {
        "t_seaql_migrations".into_iden()
    }
}
