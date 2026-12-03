use uvmeter_core::wire::site_config::SiteConfig;
use worker::{Request, Result, Url};

/// 来源校验：请求的 Origin（缺失时退回 Referer）主机必须在站点白名单内，防止 site_id 被盗用。
pub struct OriginGuard {
    host: Option<String>,
}

impl OriginGuard {
    pub fn from_request(req: &Request) -> Result<Self> {
        let headers = req.headers();
        // sendBeacon/fetch 跨域 POST 会带 Origin；部分旧浏览器或隐私设置下只剩 Referer。
        let source = match headers.get("Origin")? {
            Some(origin) => Some(origin),
            None => headers.get("Referer")?,
        };
        let host = source
            .and_then(|raw| Url::parse(&raw).ok())
            .and_then(|url| url.host_str().map(str::to_owned));
        Ok(Self { host })
    }

    /// 无法确定来源的请求一律不放行。
    pub fn allows(&self, site: &SiteConfig) -> bool {
        self.host.as_deref().is_some_and(|host| site.allows_host(host))
    }
}
