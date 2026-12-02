use url::form_urlencoded::byte_serialize;

use crate::infra::cloudflare::api_client::CloudflareApiClient;

/// Workers KV 命名空间的读写（经 Cloudflare REST API）。只认 KV 协议，key 的格式由调用方决定。
#[derive(Debug, Clone)]
pub struct KvNamespaceClient {
    api: CloudflareApiClient,
    namespace_id: String,
}

impl KvNamespaceClient {
    pub fn new(api: CloudflareApiClient, namespace_id: String) -> Self {
        Self { api, namespace_id }
    }

    /// 写入（覆盖）一个 key。KV 是最终一致的：边缘各机房最长约 60 秒后读到新值。
    pub async fn put(&self, key: &str, value: String) -> anyhow::Result<()> {
        self.api.put_account_text(&self.value_path(key), value).await
    }

    pub async fn delete(&self, key: &str) -> anyhow::Result<()> {
        self.api.delete_account(&self.value_path(key)).await
    }

    /// key 要做 URL 编码：站点配置的 key 带冒号（`site:xxx`）。
    fn value_path(&self, key: &str) -> String {
        let encoded: String = byte_serialize(key.as_bytes()).collect();
        format!("storage/kv/namespaces/{}/values/{encoded}", self.namespace_id)
    }
}
