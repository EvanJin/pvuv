//! 线上（wire）格式：SDK → 边缘 → 队列 → 源站，以及源站写、边缘读的 KV 站点配置。
//!
//! 字段一律 snake_case。参考实现 SDK 用 `s`/`e`/`u`/`vid` 短键省字节，这里改用完整字段名：
//! 本项目没有存量线上数据，可读性与前后端契约一致性优先于每条几十字节的差别。

pub mod edge_context;
pub mod ingest_event;
pub mod queued_event;
pub mod site_config;
