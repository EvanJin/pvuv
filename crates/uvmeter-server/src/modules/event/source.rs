use std::path::{Path, PathBuf};

use anyhow::Context;
use uvmeter_core::wire::queued_event::QueuedEvent;
use tokio::fs::File;
use tokio::io::{AsyncBufReadExt, BufReader, Lines};
use tracing::warn;
use uvmeter_infra::cloudflare::queue_pull::QueuePullClient;

use crate::config::ConsumeConfig;

/// 从事件源取到的一条已解码事件。
#[derive(Debug, Clone)]
pub struct SourcedEvent {
    /// 幂等键：队列消息 ID（重投不变）。
    pub message_id: String,
    /// 确认消费用的回执（队列的 lease_id）。
    pub receipt: String,
    pub queued: QueuedEvent,
}

/// 事件源。线上是 Cloudflare Queue，本地开发是 jsonl 文件。
pub trait EventSource {
    /// 取下一批事件。`Ok(None)` 表示事件源已耗尽（文件读完）；队列永远不会耗尽，空队列返回空批。
    async fn next_batch(&mut self) -> anyhow::Result<Option<Vec<SourcedEvent>>>;

    /// 确认这些回执对应的事件已持久化。
    async fn ack(&mut self, receipts: &[String]) -> anyhow::Result<()>;
}

/// 队列消息体解码，两种事件源共用。
pub struct QueuedEventDecoder;

impl QueuedEventDecoder {
    /// 解码并校验版本。
    ///
    /// 消息版本比本消费端新时拒绝：说明边缘先于源站发了版，违反「先发消费端」的发版顺序。
    /// 不 ack 这类消息，它们会重投直到消费端升级，或进入死信队列等待回放，而不会被静默丢弃。
    pub fn decode(bytes: &[u8]) -> anyhow::Result<QueuedEvent> {
        let queued: QueuedEvent = serde_json::from_slice(bytes).context("decode queued event json")?;
        if queued.schema_version > QueuedEvent::SCHEMA_VERSION {
            anyhow::bail!(
                "queued event schema_version {} is newer than supported {}",
                queued.schema_version,
                QueuedEvent::SCHEMA_VERSION
            );
        }
        Ok(queued)
    }
}

/// Cloudflare Queue（HTTP pull）事件源。
pub struct CfQueueSource {
    client: QueuePullClient,
    config: ConsumeConfig,
}

impl CfQueueSource {
    pub fn new(client: QueuePullClient, config: ConsumeConfig) -> Self {
        Self { client, config }
    }
}

impl EventSource for CfQueueSource {
    async fn next_batch(&mut self) -> anyhow::Result<Option<Vec<SourcedEvent>>> {
        let messages = self
            .client
            .pull(self.config.batch_size, self.config.visibility_timeout_ms)
            .await?;
        let mut events = Vec::with_capacity(messages.len());
        for message in messages {
            match QueuedEventDecoder::decode(&message.payload()) {
                Ok(queued) => events.push(SourcedEvent {
                    message_id: message.id,
                    receipt: message.lease_id,
                    queued,
                }),
                // 不 ack：租约到期后重投，超过重试上限进死信队列留证。
                Err(err) => warn!(message_id = %message.id, error = ?err, "skip undecodable queue message"),
            }
        }
        Ok(Some(events))
    }

    async fn ack(&mut self, receipts: &[String]) -> anyhow::Result<()> {
        self.client.ack(receipts).await
    }
}

/// jsonl 文件事件源（本地开发）：每行一条 `QueuedEvent`。
///
/// 消息 ID 由文件名 + 行号生成，同一文件重复导入会被主键去重，便于反复调试。
pub struct FileSource {
    path: PathBuf,
    lines: Lines<BufReader<File>>,
    line_no: u64,
    batch_size: usize,
}

impl FileSource {
    pub async fn open(path: &Path, batch_size: u32) -> anyhow::Result<Self> {
        let file = File::open(path)
            .await
            .with_context(|| format!("open {}", path.display()))?;
        Ok(Self {
            path: path.to_owned(),
            lines: BufReader::new(file).lines(),
            line_no: 0,
            batch_size: usize::try_from(batch_size).unwrap_or(100),
        })
    }
}

impl EventSource for FileSource {
    async fn next_batch(&mut self) -> anyhow::Result<Option<Vec<SourcedEvent>>> {
        let mut events = Vec::new();
        while events.len() < self.batch_size {
            let Some(line) = self.lines.next_line().await? else {
                break;
            };
            self.line_no += 1;
            if line.trim().is_empty() {
                continue;
            }
            match QueuedEventDecoder::decode(line.as_bytes()) {
                Ok(queued) => {
                    let message_id = format!("file:{}:{}", self.path.display(), self.line_no);
                    events.push(SourcedEvent {
                        receipt: message_id.clone(),
                        message_id,
                        queued,
                    });
                }
                Err(err) => warn!(line = self.line_no, error = ?err, "skip undecodable line"),
            }
        }
        if events.is_empty() {
            return Ok(None);
        }
        Ok(Some(events))
    }

    /// 文件没有确认语义。
    async fn ack(&mut self, _receipts: &[String]) -> anyhow::Result<()> {
        Ok(())
    }
}
