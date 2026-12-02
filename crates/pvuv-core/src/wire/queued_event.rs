use serde::{Deserialize, Serialize};

use crate::score::outcome::Score;
use crate::wire::edge_context::EdgeContext;
use crate::wire::ingest_event::IngestEvent;

/// 边缘写入队列、源站拉取消费的消息：一条事件一条消息。
///
/// 边缘与源站分开发版，这个结构就是两者之间的契约。演进规则：
/// 1. 改结构时 `schema_version` +1，源站消费端先发版并同时兼容新旧版本；
/// 2. 再发边缘开始写新版本；
/// 3. 删字段分两次发版：先让消费端不依赖，再让边缘停写。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct QueuedEvent {
    pub schema_version: u16,
    pub event: IngestEvent,
    pub edge: EdgeContext,
    /// 边缘实时初审给出的分数（`score_stage = realtime`），源站后续复审可改判。
    pub score: Score,
}

impl QueuedEvent {
    /// 当前写入的消息版本。
    pub const SCHEMA_VERSION: u16 = 1;

    /// 组装一条当前版本的队列消息。
    pub fn new(event: IngestEvent, edge: EdgeContext, score: Score) -> Self {
        Self {
            schema_version: Self::SCHEMA_VERSION,
            event,
            edge,
            score,
        }
    }
}
