use std::net::IpAddr;

use hmac::{Hmac, KeyInit, Mac};
use uvmeter_core::wire::edge_context::EdgeContext;
use sha2::Sha256;
use worker::{Date, Request, Result};

/// 从 `request.cf` 与请求头补全服务端事实，并在边缘就把 IP 哈希掉。
pub struct EdgeEnricher {
    secret: String,
}

impl EdgeEnricher {
    /// 哈希截断长度（十六进制字符数）。16 位 = 64 bit，同一部署内碰撞概率可忽略，又不至于可逆枚举。
    const HASH_HEX_LEN: usize = 16;

    pub fn new(secret: String) -> Self {
        Self { secret }
    }

    pub fn enrich(&self, req: &Request) -> Result<EdgeContext> {
        let headers = req.headers();
        // CF-Connecting-IP 由 Cloudflare 写入，客户端无法伪造；本地 wrangler dev 下可能缺失。
        let ip = headers.get("CF-Connecting-IP")?.unwrap_or_default();
        let cf = req.cf();
        Ok(EdgeContext {
            received_at_ms: i64::try_from(Date::now().as_millis()).unwrap_or_default(),
            country: cf.and_then(|c| c.country()),
            region: cf.and_then(|c| c.region()),
            city: cf.and_then(|c| c.city()),
            timezone: cf.and_then(|c| c.timezone_name()),
            asn: cf.and_then(|c| c.asn()),
            as_organization: cf.and_then(|c| c.as_organization()),
            colo: cf.map(|c| c.colo()),
            http_protocol: cf.map(|c| c.http_protocol()),
            tls_version: cf.map(|c| c.tls_version()),
            user_agent: headers.get("User-Agent")?,
            ip_hash: self.hash(&ip),
            ip_prefix_hash: self.hash(&Self::network_prefix(&ip)),
            sec_fetch_present: headers.get("Sec-Fetch-Site")?.is_some(),
        })
    }

    /// HMAC-SHA256 后截断。带密钥是为了防止拿 IPv4 全空间（约 43 亿）彩虹表反查。
    fn hash(&self, value: &str) -> String {
        // HMAC 接受任意长度密钥，new_from_slice 不会失败。
        let Ok(mut mac) = Hmac::<Sha256>::new_from_slice(self.secret.as_bytes()) else {
            return String::new();
        };
        mac.update(value.as_bytes());
        let mut digest = hex::encode(mac.finalize().into_bytes());
        digest.truncate(Self::HASH_HEX_LEN);
        digest
    }

    /// IPv4 取 /24、IPv6 取 /48 网段，用于识别同网段批量刷量。解析失败时原样返回。
    fn network_prefix(ip: &str) -> String {
        match ip.parse::<IpAddr>() {
            Ok(IpAddr::V4(v4)) => {
                let [a, b, c, _] = v4.octets();
                format!("{a}.{b}.{c}.0/24")
            }
            Ok(IpAddr::V6(v6)) => {
                let [a, b, c, ..] = v6.segments();
                format!("{a:x}:{b:x}:{c:x}::/48")
            }
            Err(_) => ip.to_owned(),
        }
    }
}
