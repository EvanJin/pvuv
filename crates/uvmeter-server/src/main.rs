//! uvmeter 源站：从 Cloudflare Queue 拉取上报事件落库，并提供查询 API。
//!
//! 单二进制，按子命令扮演不同角色（见 [`cli::Command`]）；小规模部署跑 `all` 一个进程即可。

mod app;
mod cli;
mod config;
mod entity;
mod http;
mod infra;
mod migration;
mod modules;

/// 进程入口（框架要求的函数形态），全部逻辑委托给 [`app::App`]。
#[tokio::main]
async fn main() -> anyhow::Result<()> {
    app::App::run().await
}
