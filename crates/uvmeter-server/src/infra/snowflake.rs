use std::sync::{Arc, Mutex, PoisonError};

use anyhow::ensure;
use chrono::Utc;
use serde::{Serialize, Serializer};
use sha2::{Digest, Sha256};
use tracing::info;

/// 雪花 ID 生成器：各表 `id` 主键都由它发（2026-12-03 用户：「id 字段全部使用雪花 id，不用自增 ID」）。
///
/// 布局（63 位正数，放得进 BIGINT）：41 位毫秒时间（自 [`Self::EPOCH_MS`] 起，约 69 年）· 10 位机器号 · 12 位序列。
/// 同一毫秒内最多 4096 个；同一进程内严格递增。
///
/// 不阻塞等下一毫秒：用「逻辑时钟」= max(当前毫秒, 上次毫秒)。序列用完就借下一毫秒，时钟回拨时沿用上次的毫秒继续发。
/// 两种情况下 ID 都不重复、不倒退，只是时间部分短暂领先真实时间 —— 在 async 运行时里不能为发号而 sleep 卡住线程。
///
/// 机器号取自本机标识（[`Self::for_this_machine`]，2026-12-03 用户：「worker id 取机器 ID 就行」），不用配置。
/// 克隆共享同一个状态（`Arc`），一个进程只建一个。
#[derive(Debug, Clone)]
pub struct SnowflakeGenerator {
    worker_id: i64,
    state: Arc<Mutex<SnowflakeState>>,
}

/// 上次发号的逻辑毫秒与该毫秒内的序列。
#[derive(Debug, Default)]
struct SnowflakeState {
    last_ms: i64,
    sequence: i64,
}

impl SnowflakeGenerator {
    /// 自定义纪元 2026-01-01T00:00:00Z：比 Unix 纪元晚，41 位时间能用到 2095 年前后。**上线后不能改**，改了会和已发的 ID 撞。
    const EPOCH_MS: i64 = 1_767_225_600_000;
    const WORKER_BITS: u32 = 10;
    const SEQUENCE_BITS: u32 = 12;
    const MAX_WORKER_ID: u16 = (1 << Self::WORKER_BITS) - 1;
    const SEQUENCE_MASK: i64 = (1 << Self::SEQUENCE_BITS) - 1;

    /// Linux 的机器标识文件（systemd / dbus 写入）。
    const MACHINE_ID_PATH: &'static str = "/etc/machine-id";

    /// 用本机标识算机器号：`/etc/machine-id` + 主机名，SHA-256 后取低 10 位。
    ///
    /// 两个都用：容器里 `/etc/machine-id` 常常为空，或同一镜像的所有容器都一样；主机名则每个容器不同
    /// （Docker / Railway 默认是容器 ID）。宿主机上直接跑时 machine-id 就能区分机器。
    ///
    /// ⚠️ 10 位只有 1024 个号，哈希可能撞：同时运行 n 个进程时撞号概率约 n²/2048（2 个副本约 0.1%）。
    /// 撞号的两个进程在同一毫秒发号才会产生重复 ID，此时插入会因主键冲突报错，不会悄悄写错数据。
    pub fn for_this_machine() -> anyhow::Result<Self> {
        let machine_id = std::fs::read_to_string(Self::MACHINE_ID_PATH).unwrap_or_default();
        let hostname = std::env::var("HOSTNAME")
            .ok()
            .or_else(|| std::fs::read_to_string("/etc/hostname").ok())
            .unwrap_or_default();
        let identity = format!("{}\n{}", machine_id.trim(), hostname.trim());
        ensure!(!identity.trim().is_empty(), "cannot derive snowflake worker id: no /etc/machine-id and no hostname");
        let digest = Sha256::digest(identity.as_bytes());
        let worker_id = u16::from_be_bytes([digest[0], digest[1]]) & Self::MAX_WORKER_ID;
        info!(worker_id, "snowflake worker id derived from machine identity");
        Ok(Self {
            worker_id: i64::from(worker_id),
            state: Arc::new(Mutex::new(SnowflakeState::default())),
        })
    }

    /// 发一个新 ID。
    pub fn next_id(&self) -> i64 {
        // 锁里只有几次整数运算，不会 panic；万一中毒，状态仍是一致的，接着用
        let mut state = self.state.lock().unwrap_or_else(PoisonError::into_inner);
        let mut ms = Utc::now().timestamp_millis().max(state.last_ms);
        if ms == state.last_ms {
            state.sequence = (state.sequence + 1) & Self::SEQUENCE_MASK;
            if state.sequence == 0 {
                ms += 1;
            }
        } else {
            state.sequence = 0;
        }
        state.last_ms = ms;
        ((ms - Self::EPOCH_MS) << (Self::WORKER_BITS + Self::SEQUENCE_BITS))
            | (self.worker_id << Self::SEQUENCE_BITS)
            | state.sequence
    }
}

/// 接口上的雪花 ID：**序列化成字符串**。雪花 ID 超过 2^53，JS 的 Number 装不下会丢精度，前端按字符串收。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct SnowflakeId(pub i64);

impl Serialize for SnowflakeId {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.collect_str(&self.0)
    }
}
