use uvmeter_core::wire::site_config::SiteConfig;
use tracing::debug;
use uvmeter_infra::cloudflare::kv::KvNamespaceClient;

use crate::modules::site::domain::Site;

/// 把站点配置发布到边缘 KV（`SITE_CONFIG`），边缘 `/in` 据此校验来源域名。
///
/// 没配 KV（本地开发）时什么都不做：库照常写，只是边缘不认识这个站点。
#[derive(Debug, Clone)]
pub struct SiteEdgePublisher {
    kv: Option<KvNamespaceClient>,
}

impl SiteEdgePublisher {
    pub fn new(kv: Option<KvNamespaceClient>) -> Self {
        Self { kv }
    }

    pub async fn publish(&self, site: &Site) -> anyhow::Result<()> {
        let Some(kv) = &self.kv else {
            debug!(site_id = %site.site_id, "edge kv not configured; skip publish");
            return Ok(());
        };
        let config = SiteConfig {
            site_id: site.site_id.clone(),
            allowed_domains: site.allowed_domains.clone(),
        };
        kv.put(&SiteConfig::kv_key(&site.site_id), serde_json::to_string(&config)?)
            .await
    }

    pub async fn remove(&self, site_id: &str) -> anyhow::Result<()> {
        let Some(kv) = &self.kv else {
            debug!(%site_id, "edge kv not configured; skip remove");
            return Ok(());
        };
        kv.delete(&SiteConfig::kv_key(site_id)).await
    }
}
