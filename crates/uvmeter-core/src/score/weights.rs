use serde::{Deserialize, Serialize};

/// 各信号的加分权重与判定阈值。
///
/// `Default` 是参考实现公开的**示例默认值**；生产部署通过 `config.local.toml` 覆盖，
/// 打分器只读这个结构、代码里不硬编码数值，这样调参不需要发版，也不会暴露给刷手。
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct ScoreWeights {
    pub ua_client_hints_mismatch: u8,
    pub datacenter_asn: u8,
    pub sec_fetch_missing: u8,
    pub timezone_mismatch: u8,
    pub device_mismatch: u8,
    /// 有交互时的信任减分：真人行为是最难伪造的信号。
    pub interacted_trust: u8,
    /// 分数 ≥ 此值判 suspect。
    pub suspect_from: u8,
    /// 分数 ≥ 此值判 bot。
    pub bot_from: u8,
}

impl Default for ScoreWeights {
    fn default() -> Self {
        Self {
            ua_client_hints_mismatch: 25,
            datacenter_asn: 35,
            sec_fetch_missing: 25,
            timezone_mismatch: 20,
            device_mismatch: 10,
            interacted_trust: 10,
            suspect_from: 30,
            bot_from: 70,
        }
    }
}
