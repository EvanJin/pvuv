//! Waffo Pancake（收款渠道，记录商户 MoR）的协议层：请求签名、动作接口、GraphQL、托管页链接、回调验签。
//!
//! Waffo 没有 Rust SDK，这里照 `@waffo/pancake-ts` 0.26（meme 在用的版本）逐项移植；只认 Waffo 协议，不认业务字段
//! （套餐、价格代码、本站订单号的含义在 `uvmeter-server` 的 `modules::billing`）。

pub mod client;
pub mod keys;
pub mod webhook;

use serde::Deserialize;

/// Waffo 商户凭据（照 meme 的 `WAFFO_*`；源站经 `UVMETER_WAFFO__MERCHANT_ID` / `__STORE_ID` / `__PRIVATE_KEY` /
/// `__ENVIRONMENT` 注入）。
#[derive(Clone, Deserialize)]
pub struct WaffoConfig {
    /// 控制台「API 与开发」里的 `MER_…`。
    pub merchant_id: String,
    /// 店铺 `STO_…`。回调里的 `storeId` 必须等于它（同一商户下别的店铺的事件也能验签通过）。
    pub store_id: String,
    /// API Key 的 RSA 私钥：PEM（PKCS#8 或 PKCS#1）、转义成 `\n` 的单行 PEM、或去掉头尾的 Base64 都认。
    /// **只能经环境变量注入，永不进日志、永不下发**（所以本类型手写 `Debug`，不打印它）。
    pub private_key: String,
    /// `test` / `prod`：决定回调验签用哪把公钥、托管页链接带不带 `?test=true`。**留空按 `test`**（照 meme：生产忘了设，
    /// 生产回调会全部验签失败，日志里一眼可见；反过来默认 prod 的话测试环境的事件会被当成真钱）。API Key 本身绑定环境，两者必须一致。
    #[serde(default)]
    pub environment: WaffoEnvironment,
    /// API 地址，默认 `https://api.waffo.ai`（两个环境同一个地址，环境由密钥决定）。
    #[serde(default = "WaffoConfig::default_api_base_url")]
    pub api_base_url: String,
}

/// Waffo 的两个环境，线上写法与回调的 `mode` 字段一致（`test` / `prod`）。
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum WaffoEnvironment {
    #[default]
    Test,
    Prod,
}

impl WaffoConfig {
    fn default_api_base_url() -> String {
        "https://api.waffo.ai".to_owned()
    }
}

impl std::fmt::Debug for WaffoConfig {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("WaffoConfig")
            .field("merchant_id", &self.merchant_id)
            .field("store_id", &self.store_id)
            .field("environment", &self.environment)
            .field("api_base_url", &self.api_base_url)
            .finish_non_exhaustive()
    }
}

impl WaffoEnvironment {
    /// 与回调 `mode`、客户会话的 `X-Environment` 头一致的写法。
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Test => "test",
            Self::Prod => "prod",
        }
    }
}
