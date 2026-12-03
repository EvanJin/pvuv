use bitflags::bitflags;
use serde::{Deserialize, Serialize};

bitflags! {
    /// 命中信号位图，落库为一个 32 位整数。
    ///
    /// 位值与参考实现 pvuv.ai §6.2 保持一致：位值一旦进了库就是存量数据，
    /// 以后迁移或对照参考实现的报表时不需要转换。新信号只能追加新位，不能复用旧位。
    ///
    /// 线上（队列消息）序列化为整数：经 `u32` 中转，而不是 bitflags 自带的 `"A | B"` 文本格式。
    #[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
    #[serde(from = "u32", into = "u32")]
    pub struct BotFlags: u32 {
        const WEBDRIVER = 0x0001;
        const AUTOMATION_GLOBALS = 0x0002;
        const UA_CLIENT_HINTS_MISMATCH = 0x0004;
        const DATACENTER_ASN = 0x0008;
        const SEC_FETCH_MISSING = 0x0010;
        const TIMEZONE_MISMATCH = 0x0020;
        const NO_INTERACTION_NO_LEAVE = 0x0040;
        const SOFTWARE_WEBGL = 0x0080;
        const MECHANICAL_TIMING = 0x0100;
        const BLOCKLIST_CLUSTER = 0x0200;
        const HONEYPOT = 0x0400;
        const DEVICE_MISMATCH = 0x0800;
        const ANDROID_NO_MOTION = 0x1000;
        const MOTION_STATIC = 0x2000;
    }
}

impl BotFlags {
    /// 硬信号：命中任一直接判满分，不再累加权重。
    pub const HARD: Self = Self::WEBDRIVER
        .union(Self::AUTOMATION_GLOBALS)
        .union(Self::HONEYPOT);
}

impl From<u32> for BotFlags {
    /// 保留未知位：较新的边缘可能写入本版本还不认识的信号位，消费端不能把它们丢掉。
    fn from(bits: u32) -> Self {
        Self::from_bits_retain(bits)
    }
}

impl From<BotFlags> for u32 {
    fn from(flags: BotFlags) -> Self {
        flags.bits()
    }
}
