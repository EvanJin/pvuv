//! 事件域：从事件源拉取队列消息 → 转成落库行 → 批量写入 → 确认消费。

pub mod consumer;
pub mod event_repository;
pub mod event_row;
pub mod partition;
pub mod source;
