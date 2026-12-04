//! 源站的基础设施：与外部系统和宿主打交道的客户端，不认识任何业务字段。
//!
//! 放这里的判据是「依不依赖业务」，不是「在哪先用到」：认识本站的表、套餐、站点、价格代码含义的逻辑都在
//! `uvmeter-server` 的业务模块里，经这里的客户端调外部系统。每个客户端的构造参数是它自己的凭据（`GoogleConfig`、
//! `WaffoConfig` …）或原始字符串；源站的 `AppConfig` 把它们嵌进来，环境变量的名字由那一层决定。

pub mod cloudflare;
pub mod google;
pub mod logging;
pub mod shutdown;
pub mod snowflake;
pub mod waffo;
