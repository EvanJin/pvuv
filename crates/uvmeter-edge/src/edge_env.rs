use worker::{Env, KvStore, Queue, Result};

/// Worker 绑定的集中访问点：绑定名只在这里出现一次，必须与 `wrangler.toml` 保持一致。
pub struct EdgeEnv {
    env: Env,
}

impl EdgeEnv {
    /// 站点配置 KV，源站在站点增改时写入（格式见 `uvmeter_core::wire::site_config`）。
    const SITE_CONFIG_KV: &'static str = "SITE_CONFIG";
    /// 上报队列（producer 绑定），源站以 HTTP pull 方式消费。
    const INGEST_QUEUE: &'static str = "INGEST_QUEUE";
    /// IP 哈希密钥（`wrangler secret put IP_HASH_SECRET`）。轮换会让 IP 哈希不连续，按年轮换即可。
    const IP_HASH_SECRET: &'static str = "IP_HASH_SECRET";

    pub fn new(env: Env) -> Self {
        Self { env }
    }

    pub fn site_config_kv(&self) -> Result<KvStore> {
        self.env.kv(Self::SITE_CONFIG_KV)
    }

    pub fn ingest_queue(&self) -> Result<Queue> {
        self.env.queue(Self::INGEST_QUEUE)
    }

    pub fn ip_hash_secret(&self) -> Result<String> {
        Ok(self.env.secret(Self::IP_HASH_SECRET)?.to_string())
    }
}
