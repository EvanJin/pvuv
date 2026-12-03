use uvmeter_core::score::scorer::Scorer;
use uvmeter_core::wire::ingest_event::IngestBatch;
use uvmeter_core::wire::queued_event::QueuedEvent;
use worker::{Request, Response, Result};

use crate::edge_env::EdgeEnv;
use crate::ingest::enricher::EdgeEnricher;
use crate::ingest::origin_guard::OriginGuard;
use crate::ingest::site_config_cache::SiteConfigCache;
use crate::router::EdgeRouter;

/// `POST /in` 处理器：校验 → 补全 → 实时初审 → 批量入队。
///
/// 被丢弃的单条事件（字段非法、站点不存在、来源不在白名单）一律静默跳过、整体仍返回 204：
/// 不给刷手任何可用来调试绕过方式的反馈。
pub struct IngestController<'a> {
    env: &'a EdgeEnv,
}

impl<'a> IngestController<'a> {
    /// 请求体上限 64 KiB：20 条事件的正常体积在 10 KiB 以内，超出基本是滥用。
    const MAX_BODY_BYTES: usize = 64 * 1024;

    pub fn new(env: &'a EdgeEnv) -> Self {
        Self { env }
    }

    pub async fn handle(&self, mut req: Request) -> Result<Response> {
        let body = req.text().await?;
        if body.len() > Self::MAX_BODY_BYTES {
            return Self::respond(413);
        }
        let Ok(batch) = serde_json::from_str::<IngestBatch>(&body) else {
            return Self::respond(400);
        };
        let Ok(events) = batch.into_events() else {
            return Self::respond(413);
        };

        let guard = OriginGuard::from_request(&req)?;
        let edge = EdgeEnricher::new(self.env.ip_hash_secret()?).enrich(&req)?;
        let mut sites = SiteConfigCache::new(self.env.site_config_kv()?);
        // 权重暂用示例默认值；接入私有配置后改为从 KV 读取，见 ScoreWeights 的说明。
        let scorer = Scorer::default();

        let mut queued = Vec::with_capacity(events.len());
        for event in events {
            if event.validate().is_err() {
                continue;
            }
            let Some(site) = sites.get(&event.site_id).await? else {
                continue;
            };
            if !guard.allows(&site) {
                continue;
            }
            let score = scorer.score_realtime(&event, &edge);
            queued.push(QueuedEvent::new(event, edge.clone(), score));
        }

        if !queued.is_empty() {
            // 默认 content type 为 json：源站 HTTP pull 只能解码 json/text/bytes，不能用 v8 序列化。
            self.env.ingest_queue()?.send_batch(queued).await?;
        }
        Self::respond(204)
    }

    fn respond(status: u16) -> Result<Response> {
        Ok(Response::empty()?
            .with_status(status)
            .with_headers(EdgeRouter::cors_headers()?))
    }
}
