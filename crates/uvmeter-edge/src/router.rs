use worker::{Env, Headers, Method, Request, Response, Result};

use crate::edge_env::EdgeEnv;
use crate::ingest::controller::IngestController;

/// 边缘路由。路径刻意避开拦截关键词（stat/track/analytics/collect…），沿用参考实现的 `/in`、`/v`。
pub struct EdgeRouter {
    env: EdgeEnv,
}

impl EdgeRouter {
    pub fn new(env: Env) -> Self {
        Self { env: EdgeEnv::new(env) }
    }

    pub async fn handle(&self, req: Request) -> Result<Response> {
        let path = req.path();
        if path != "/in" {
            return Response::error("not found", 404);
        }
        match req.method() {
            Method::Post => IngestController::new(&self.env).handle(req).await,
            // SDK 用 text/plain 避免预检，这里仍兜底响应预检，防止自定义集成用了 JSON content-type。
            Method::Options => Ok(Response::empty()?.with_status(204).with_headers(Self::cors_headers()?)),
            _ => Response::error("method not allowed", 405),
        }
    }

    /// 上报接口的 CORS 头。用 `*`：上报不带凭据，来源合法性由站点白名单在服务端判断。
    pub fn cors_headers() -> Result<Headers> {
        let headers = Headers::new();
        headers.set("Access-Control-Allow-Origin", "*")?;
        headers.set("Access-Control-Allow-Methods", "POST, OPTIONS")?;
        headers.set("Access-Control-Allow-Headers", "Content-Type")?;
        headers.set("Access-Control-Max-Age", "86400")?;
        Ok(headers)
    }
}
