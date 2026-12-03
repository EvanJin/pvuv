//! 与宿主和外部系统打交道的基础设施，不认识任何业务字段。

pub mod cloudflare;
pub mod google;
pub mod postgres;
pub mod shutdown;
pub mod snowflake;
