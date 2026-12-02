use serde::{Deserialize, Serialize};

/// 存在边缘 KV（`SITE_CONFIG` 命名空间）里的站点配置：源站在站点增改时写入，边缘 `/in` 读取。
///
/// 放在 core 而不是任一侧：它是两边共同遵守的契约，放在哪一侧另一侧都得照抄一份。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SiteConfig {
    pub site_id: String,
    /// 允许上报的域名白名单，防止 site_id 被盗用到别的站点。条目匹配自身及其子域名。
    pub allowed_domains: Vec<String>,
}

impl SiteConfig {
    /// KV 中的 key 格式。
    pub fn kv_key(site_id: &str) -> String {
        format!("site:{site_id}")
    }

    /// 判断请求来源主机是否在白名单内：完全相等，或是某个白名单域名的子域名。
    ///
    /// 子域名判断必须带点号前缀，否则 `evilexample.com` 会被误判为 `example.com` 的子域。
    pub fn allows_host(&self, host: &str) -> bool {
        let host = host.trim_end_matches('.').to_ascii_lowercase();
        self.allowed_domains.iter().any(|domain| {
            let domain = domain.to_ascii_lowercase();
            host == domain || host.ends_with(&format!(".{domain}"))
        })
    }
}
