//! 虚假流量打分：信号位图、判定、权重与打分器。
//!
//! 只描述架构与信号目录；具体权重和阈值是可被规避的调优参数，仓库里只放示例默认值，
//! 生产值放在 gitignore 的 `config.local.toml`（参考实现 §21 的做法）。

pub mod bot_flags;
pub mod outcome;
pub mod scorer;
pub mod weights;
