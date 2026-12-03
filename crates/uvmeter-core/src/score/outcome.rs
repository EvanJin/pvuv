use serde::{Deserialize, Serialize};

use crate::score::bot_flags::BotFlags;

/// 流量判定。线上与库里都是 snake_case 字符串。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Verdict {
    Clean,
    Suspect,
    Bot,
    /// 自报身份的爬虫（搜索引擎、AI 采集等），与恶意 bot 分开统计。
    Crawler,
}

/// 分数由哪一审给出，用于展示「初审 → 批量改判」的变化。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ScoreStage {
    /// 边缘接收时的单条初审。
    Realtime,
    /// 源站把同一会话的多条事件缝合后的复审。
    Session,
    /// 每日群体统计后的改判。
    Batch,
}

/// 一次打分的结果，随事件一起入队、落库。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Score {
    /// 0–100，越高越可疑。
    pub bot_score: u8,
    pub verdict: Verdict,
    pub bot_flags: BotFlags,
    pub score_stage: ScoreStage,
}

impl Verdict {
    /// 落库用的字符串，与 serde 输出保持一致。
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Clean => "clean",
            Self::Suspect => "suspect",
            Self::Bot => "bot",
            Self::Crawler => "crawler",
        }
    }
}

impl ScoreStage {
    /// 落库用的字符串，与 serde 输出保持一致。
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Realtime => "realtime",
            Self::Session => "session",
            Self::Batch => "batch",
        }
    }
}
