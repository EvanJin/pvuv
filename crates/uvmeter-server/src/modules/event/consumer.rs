use std::time::Duration;

use tracing::{error, info, warn};

use crate::modules::event::event_row::EventRow;
use crate::modules::event::event_repository::EventStore;
use crate::modules::event::source::{EventSource, SourcedEvent};

/// 消费循环：取一批 → 转行 → 写库 → 确认。
///
/// 语义是「至少一次」：写库成功后 ack 之前崩溃，消息会重投，靠 `(event_id, ts)` 唯一约束去重变成恰好一次落库。
/// 因此进程可以在任意 await 点被取消（停机时直接 drop 本 future 即可）。
pub struct EventConsumer<S, R> {
    source: S,
    store: R,
    idle_backoff: Duration,
}

impl<S: EventSource, R: EventStore> EventConsumer<S, R> {
    pub fn new(source: S, store: R, idle_backoff: Duration) -> Self {
        Self {
            source,
            store,
            idle_backoff,
        }
    }

    /// 运行到事件源耗尽（文件）或被外部取消（队列）。
    pub async fn run(mut self) -> anyhow::Result<()> {
        loop {
            let batch = match self.source.next_batch().await {
                Ok(Some(batch)) => batch,
                Ok(None) => {
                    info!("event source exhausted");
                    return Ok(());
                }
                // 网络抖动、Cloudflare API 限流等都是暂时性的，退避后重试而不是让进程退出。
                Err(err) => {
                    error!(error = ?err, "pull events failed");
                    tokio::time::sleep(self.idle_backoff).await;
                    continue;
                }
            };
            if batch.is_empty() {
                tokio::time::sleep(self.idle_backoff).await;
                continue;
            }
            self.process(batch).await;
        }
    }

    /// 处理一批。写库失败不 ack：租约到期后整批重投。
    async fn process(&mut self, batch: Vec<SourcedEvent>) {
        let receipts: Vec<String> = batch.iter().map(|e| e.receipt.clone()).collect();
        let rows: Vec<EventRow> = batch
            .into_iter()
            .filter_map(|sourced| {
                let message_id = sourced.message_id.clone();
                let row = EventRow::from_queued(sourced.message_id, sourced.queued);
                if row.is_none() {
                    // 不可解析的 URL 重投也不会变好，随整批 ack 丢弃。
                    warn!(%message_id, "drop event with unparsable url or timestamp");
                }
                row
            })
            .collect();

        match self.store.insert_batch(&rows).await {
            Ok(inserted) => info!(received = receipts.len(), inserted, "events stored"),
            Err(err) => {
                error!(error = ?err, count = rows.len(), "store events failed; batch will be redelivered");
                tokio::time::sleep(self.idle_backoff).await;
                return;
            }
        }
        // ack 失败同样只会导致重投，已有主键去重兜底。
        if let Err(err) = self.source.ack(&receipts).await {
            error!(error = ?err, "ack events failed; batch will be redelivered");
        }
    }
}
