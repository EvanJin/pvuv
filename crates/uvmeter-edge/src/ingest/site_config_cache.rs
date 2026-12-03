use std::collections::HashMap;

use uvmeter_core::wire::site_config::SiteConfig;
use worker::{KvStore, Result};

/// 单次请求内的站点配置缓存：一批事件通常同属一个站点，避免对同一 key 重复读 KV。
pub struct SiteConfigCache {
    kv: KvStore,
    loaded: HashMap<String, Option<SiteConfig>>,
}

impl SiteConfigCache {
    /// KV 边缘缓存 60 秒：站点白名单改动在一分钟内生效，换来热路径几乎不回源 KV 中心存储。
    const KV_CACHE_TTL_SECS: u64 = 60;

    pub fn new(kv: KvStore) -> Self {
        Self {
            kv,
            loaded: HashMap::new(),
        }
    }

    /// 站点不存在时返回 `None`（同样会被缓存，避免对伪造 site_id 反复查 KV）。
    pub async fn get(&mut self, site_id: &str) -> Result<Option<SiteConfig>> {
        if let Some(cached) = self.loaded.get(site_id) {
            return Ok(cached.clone());
        }
        let config = self
            .kv
            .get(&SiteConfig::kv_key(site_id))
            .cache_ttl(Self::KV_CACHE_TTL_SECS)
            .json::<SiteConfig>()
            .await?;
        self.loaded.insert(site_id.to_owned(), config.clone());
        Ok(config)
    }
}
