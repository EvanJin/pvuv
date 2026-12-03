use chrono::{DateTime, Utc};
use rand::RngExt;
use serde::{Deserialize, Serialize};

use crate::http::error::ApiError;

/// 站点（线上字段 snake_case）。库内的雪花 `id` 不出现在接口上，对外只认 `site_id`；
/// 库里的毫秒时间戳在 `SiteRepository` 转成这里的 `DateTime`，接口上仍是 ISO 字符串（前端契约不变）。
#[derive(Debug, Clone, Serialize)]
pub struct Site {
    pub site_id: String,
    pub name: String,
    pub allowed_domains: Vec<String>,
    pub created_at: DateTime<Utc>,
}

/// 新建/修改站点的请求体。
#[derive(Debug, Clone, Deserialize)]
pub struct SiteInput {
    pub name: String,
    pub allowed_domains: Vec<String>,
}

/// 删除站点的响应。
#[derive(Debug, Clone, Serialize)]
pub struct SiteDeleted {
    pub site_id: String,
}

impl SiteInput {
    const MAX_NAME_LEN: usize = 64;
    /// 一个站点最多绑定的域名数：再多基本是滥用白名单。
    const MAX_DOMAINS: usize = 20;
    /// DNS 主机名上限。
    const MAX_DOMAIN_LEN: usize = 253;

    /// 校验并规范化：名称去首尾空白；域名转小写、去掉误填的协议/路径/端口、去重。
    ///
    /// 白名单按「自身及子域名」匹配（见 `uvmeter_core::wire::site_config::SiteConfig::allows_host`），
    /// 所以填 `example.com` 就覆盖了 `www.example.com`、`blog.example.com`。
    pub fn normalized(self) -> Result<Self, ApiError> {
        let name = self.name.trim().to_owned();
        if name.is_empty() || name.chars().count() > Self::MAX_NAME_LEN {
            return Err(ApiError::Invalid(format!("Site name must be 1–{} characters.", Self::MAX_NAME_LEN)));
        }
        let mut domains: Vec<String> = Vec::new();
        for raw in &self.allowed_domains {
            let domain = Self::clean_domain(raw)?;
            if !domains.contains(&domain) {
                domains.push(domain);
            }
        }
        if domains.is_empty() || domains.len() > Self::MAX_DOMAINS {
            return Err(ApiError::Invalid(format!("Add 1–{} domains.", Self::MAX_DOMAINS)));
        }
        Ok(Self {
            name,
            allowed_domains: domains,
        })
    }

    /// 把用户填的地址收成纯主机名，例如 `https://www.Example.com/path` → `www.example.com`。
    fn clean_domain(raw: &str) -> Result<String, ApiError> {
        let lowered = raw.trim().to_ascii_lowercase();
        let without_scheme = lowered.split("://").last().unwrap_or_default();
        let host = without_scheme
            .split(['/', '?', '#'])
            .next()
            .unwrap_or_default()
            .split(':')
            .next()
            .unwrap_or_default()
            .trim_end_matches('.');
        let valid_chars = host.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'.');
        // 允许 localhost：本地联调 SDK 时页面就在 localhost 上
        let looks_like_host = host.contains('.') || host == "localhost";
        if host.is_empty() || host.len() > Self::MAX_DOMAIN_LEN || !valid_chars || !looks_like_host {
            // 文案照设计稿 03d：说清是哪一行、正确的长什么样（前端原样显示在 Domains 下面）
            return Err(ApiError::Invalid(format!(
                "\"{}\" isn't a domain. Use a hostname like example.com — no spaces.",
                raw.trim()
            )));
        }
        Ok(host.to_owned())
    }
}

/// 站点 ID 生成：8 位字母数字（与参考实现一致，嵌入代码里短一些）。62^8 ≈ 2.2e14，冲突由插入重试兜底。
pub struct SiteIdGenerator;

impl SiteIdGenerator {
    const LEN: usize = 8;
    const ALPHABET: &'static [u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

    pub fn generate() -> String {
        let mut rng = rand::rng();
        (0..Self::LEN)
            .map(|_| char::from(Self::ALPHABET[rng.random_range(0..Self::ALPHABET.len())]))
            .collect()
    }
}
