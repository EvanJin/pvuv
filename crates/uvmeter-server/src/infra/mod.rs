//! 源站自己的基础设施。与业务无关的外部系统客户端（Cloudflare、Google、Waffo、雪花 ID、退出信号）在
//! `uvmeter-infra` 包里；这里只剩 PostgreSQL：它跑的是本仓的迁移（`crate::migration`，即业务表结构），离不开业务。

pub mod postgres;
