//! SeaORM 实体：一张表一个文件，文件名 = 表名（`t_` 前缀，见 2026-12-03 的命名规范）。
//!
//! 实体只描述表结构，供 repository 读写；接口上的类型（`Site`、`User`、统计行）在各模块的 `domain.rs`，
//! 由 repository 负责两者之间的转换，表结构变了不必牵动线上契约。
//! 表结构的真实来源是 `crate::migration`：改表先加迁移，再同步改这里。

pub mod audit;
pub mod t_checkouts;
pub mod t_events;
pub mod t_payment_events;
pub mod t_payments;
pub mod t_prices;
pub mod t_sessions;
pub mod t_sites;
pub mod t_subscriptions;
pub mod t_users;
