use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use serde::{Deserialize, Serialize};

use crate::infra::cloudflare::api_client::CloudflareApiClient;

/// Cloudflare Queues 的 HTTP pull consumer 客户端。
///
/// 选 pull 而不是 push：源站不需要开放入站端口；源站宕机或发版期间消息留在队列保留期内，
/// 恢复后继续拉取，不丢数据。
#[derive(Debug, Clone)]
pub struct QueuePullClient {
    api: CloudflareApiClient,
    queue_id: String,
}

/// 拉取到的一条消息。只取消费需要的字段，其余字段（attempts、metadata…）忽略。
#[derive(Debug, Clone, Deserialize)]
pub struct PulledMessage {
    /// 消息 ID，重投时不变，可用作幂等键。
    pub id: String,
    /// 本次租约 ID，ack/retry 时使用。
    pub lease_id: String,
    body: String,
}

#[derive(Debug, Deserialize)]
struct PullResult {
    #[serde(default)]
    messages: Vec<PulledMessage>,
}

#[derive(Debug, Serialize)]
struct PullRequest {
    batch_size: u32,
    visibility_timeout_ms: u64,
}

#[derive(Debug, Serialize)]
struct AckRequest<'a> {
    acks: Vec<LeaseRef<'a>>,
    retries: Vec<LeaseRef<'a>>,
}

#[derive(Debug, Serialize)]
struct LeaseRef<'a> {
    lease_id: &'a str,
}

impl PulledMessage {
    /// 消息体原始字节。
    ///
    /// 文档说明 json/bytes 类型的消息在 pull 时是 base64 编码，但文档示例又直接给了明文；
    /// 因此先按 base64 解，失败再按原文处理。JSON 文本必含 `{`，不是合法 base64，两者不会混淆。
    pub fn payload(&self) -> Vec<u8> {
        STANDARD
            .decode(self.body.as_bytes())
            .unwrap_or_else(|_| self.body.as_bytes().to_vec())
    }
}

impl QueuePullClient {
    pub fn new(api: CloudflareApiClient, queue_id: String) -> Self {
        Self { api, queue_id }
    }

    pub async fn pull(&self, batch_size: u32, visibility_timeout_ms: u64) -> anyhow::Result<Vec<PulledMessage>> {
        let request = PullRequest {
            batch_size,
            visibility_timeout_ms,
        };
        let result: PullResult = self
            .api
            .post_account(&format!("queues/{}/messages/pull", self.queue_id), &request)
            .await?;
        Ok(result.messages)
    }

    /// 确认消费。未 ack 的消息在租约到期后自动重投，超过队列 `max_retries` 进入死信队列。
    pub async fn ack(&self, lease_ids: &[String]) -> anyhow::Result<()> {
        if lease_ids.is_empty() {
            return Ok(());
        }
        let request = AckRequest {
            acks: lease_ids.iter().map(|id| LeaseRef { lease_id: id }).collect(),
            retries: Vec::new(),
        };
        let _: serde_json::Value = self
            .api
            .post_account(&format!("queues/{}/messages/ack", self.queue_id), &request)
            .await?;
        Ok(())
    }
}
