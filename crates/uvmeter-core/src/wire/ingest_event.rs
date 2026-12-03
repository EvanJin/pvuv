use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use thiserror::Error;

/// SDK 上报的单条事件。
///
/// 只包含客户端能知道的信息；地理、ASN、IP 哈希等由边缘补全（见 [`super::edge_context::EdgeContext`]），
/// 客户端即使传了也不采信，防伪造。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct IngestEvent {
    /// 站点 ID，注册站点时分配的 8 位随机串。
    pub site_id: String,
    /// 事件名：`pageview` / `page_leave` / `outbound_click` 或自定义事件。
    pub event: String,
    /// 当前页面完整 URL，UTM 与 click_id 由源站解析，不让客户端拆。
    pub url: String,
    #[serde(default)]
    pub referrer: Option<String>,
    pub visitor_id: String,
    pub session_id: String,
    /// `identify()` 之后才有。
    #[serde(default)]
    pub user_id: Option<String>,
    #[serde(default)]
    pub screen_width: Option<u32>,
    #[serde(default)]
    pub screen_height: Option<u32>,
    #[serde(default)]
    pub lang: Option<String>,
    /// `page_leave` 携带的真实可见停留时长。
    #[serde(default)]
    pub duration_ms: Option<u64>,
    /// 自定义属性，原样落库。
    #[serde(default)]
    pub props: Option<Map<String, Value>>,
    #[serde(default)]
    pub signals: ClientSignals,
    /// 客户端时间戳（毫秒）。只做参考，落库以边缘接收时间为准。
    pub client_ts: i64,
}

/// 前端采集的真实性信号，全部是粗粒度布尔值，不采原始值、不做指纹。
///
/// 参考实现把这些字段名混淆成 `x1`/`x2`…；这里不照抄：项目开源，混淆挡不住读代码的人，
/// 反而让契约难以维护。真正需要保密的是权重和阈值，它们在私有 config 里。
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct ClientSignals {
    /// `navigator.webdriver === true`。
    pub webdriver: bool,
    /// 自动化框架残留全局变量（`_phantom`、`__nightmare`、`$cdc_*` 等）。
    pub automation_globals: bool,
    /// 屏幕/设备矛盾（例如手机 UA 但 `maxTouchPoints === 0`）。
    pub device_mismatch: bool,
    /// 用户是否产生过交互（mousemove/touchstart/scroll/keydown 任一）。
    pub interacted: bool,
    /// 蜜罐链接被点击：CSS 隐藏，真人不会点。
    pub honeypot: bool,
}

/// 上报请求体：SDK 攒批发送，既可能是单条也可能是数组。
#[derive(Debug, Deserialize)]
#[serde(untagged)]
pub enum IngestBatch {
    /// 装箱：单条事件比 `Vec` 头大一个数量级，不装箱会让整个枚举按大变体占空间。
    One(Box<IngestEvent>),
    Many(Vec<IngestEvent>),
}

/// 上报校验失败的原因。只用于丢弃与计数，不回传给客户端细节，避免给刷手当调试器。
#[derive(Debug, Error)]
pub enum IngestError {
    #[error("batch too large: {0} events")]
    BatchTooLarge(usize),
    #[error("invalid field: {0}")]
    InvalidField(&'static str),
}

impl IngestBatch {
    /// 单请求最多接受的事件数。SDK 侧是「≤10 条或每 3 秒」一批，留一倍余量给离线补发。
    pub const MAX_EVENTS: usize = 20;

    /// 展平为事件列表，同时挡掉超大批次。
    pub fn into_events(self) -> Result<Vec<IngestEvent>, IngestError> {
        let events = match self {
            Self::One(event) => vec![*event],
            Self::Many(events) => events,
        };
        if events.len() > Self::MAX_EVENTS {
            return Err(IngestError::BatchTooLarge(events.len()));
        }
        Ok(events)
    }
}

impl IngestEvent {
    /// URL 最大长度：超过这个长度的基本是异常请求，直接丢弃以控制存储与队列消息大小。
    const MAX_URL_LEN: usize = 2048;
    /// visitor/session/user 等 ID 与事件名的最大长度。
    const MAX_ID_LEN: usize = 64;

    /// 结构性校验：只检查字段形态，不涉及业务判断（来源域名是否允许由边缘的 origin 校验负责）。
    pub fn validate(&self) -> Result<(), IngestError> {
        if !Self::is_site_id(&self.site_id) {
            return Err(IngestError::InvalidField("site_id"));
        }
        if !Self::is_bounded(&self.event, Self::MAX_ID_LEN) {
            return Err(IngestError::InvalidField("event"));
        }
        if !Self::is_bounded(&self.visitor_id, Self::MAX_ID_LEN) {
            return Err(IngestError::InvalidField("visitor_id"));
        }
        if !Self::is_bounded(&self.session_id, Self::MAX_ID_LEN) {
            return Err(IngestError::InvalidField("session_id"));
        }
        if !Self::is_http_url(&self.url) {
            return Err(IngestError::InvalidField("url"));
        }
        Ok(())
    }

    /// site_id 固定 8 位字母数字。
    fn is_site_id(value: &str) -> bool {
        value.len() == 8 && value.bytes().all(|b| b.is_ascii_alphanumeric())
    }

    fn is_bounded(value: &str, max: usize) -> bool {
        !value.is_empty() && value.len() <= max
    }

    fn is_http_url(value: &str) -> bool {
        value.len() <= Self::MAX_URL_LEN && (value.starts_with("https://") || value.starts_with("http://"))
    }
}
