//! uvmeter 边缘 Worker：接收 SDK 上报（`POST /in`），补全服务端事实、实时初审后写入队列。
//!
//! 热路径刻意保持极简：校验 → 补全 → 打分 → 入队 → 立即返回。落库、会话缝合、批量分析
//! 全部由源站拉取队列后完成，源站宕机也不会影响这里的可用性。

mod edge_env;
mod ingest;
mod router;

use worker::{Context, Env, Request, Response, Result, event};

use crate::router::EdgeRouter;

/// Workers 运行时强制的 fetch 入口（框架要求的函数形态，逻辑全部委托给 [`EdgeRouter`]）。
#[event(fetch)]
async fn fetch(req: Request, env: Env, _ctx: Context) -> Result<Response> {
    EdgeRouter::new(env).handle(req).await
}
