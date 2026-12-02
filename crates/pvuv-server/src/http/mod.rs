//! HTTP 横切层：路由装配、共享状态、响应信封、错误映射、提取器、健康检查。
//! 业务路由由各 `modules::*::XxxModule::router()` 提供。
//!
//! OpenAPI：utoipa 的 `#[utoipa::path]` 会在函数旁生成 trait impl，不能用在 `impl` 块内的方法上，
//! 而本项目 handler 一律是关联函数。接入时在这里用 utoipa 的 builder 集中登记路径，
//! 不要为了用宏把 handler 改回自由函数。

pub mod envelope;
pub mod error;
pub mod extract;
pub mod health;
pub mod server;
pub mod state;
