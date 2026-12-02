use serde::{Deserialize, Serialize};

/// 边缘在接收请求时补全的服务端事实，来自 `request.cf` 与请求头，客户端无法伪造。
///
/// 明文 IP 不出边缘：这里只有带密钥的截断哈希，队列和源站都拿不到原始 IP。
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct EdgeContext {
    /// 边缘接收时间（毫秒），落库时间以它为准。
    pub received_at_ms: i64,
    /// ISO 3166-1 alpha-2 国家码。
    pub country: Option<String>,
    pub region: Option<String>,
    pub city: Option<String>,
    pub timezone: Option<String>,
    pub asn: Option<u32>,
    pub as_organization: Option<String>,
    /// 处理请求的 Cloudflare 机房代码，排查地域性异常时有用。
    pub colo: Option<String>,
    /// 例如 `HTTP/2`、`HTTP/3`。
    pub http_protocol: Option<String>,
    /// 例如 `TLSv1.3`。
    pub tls_version: Option<String>,
    pub user_agent: Option<String>,
    /// HMAC(IP) 截断哈希，用于 UV 之外的去重与聚簇分析。
    pub ip_hash: String,
    /// HMAC(IP /24 段或 IPv6 /48 段) 截断哈希，用于识别同网段刷量。
    pub ip_prefix_hash: String,
    /// 是否带了 `Sec-Fetch-*` 头：现代浏览器一定会带，缺失是脚本请求的强信号。
    pub sec_fetch_present: bool,
}
