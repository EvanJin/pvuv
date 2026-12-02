use anyhow::Context;
use sqlx::PgPool;

/// 站点表访问。
#[derive(Debug, Clone)]
pub struct SiteRepository {
    pool: PgPool,
}

impl SiteRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    pub async fn exists(&self, site_id: &str) -> anyhow::Result<bool> {
        sqlx::query_scalar::<_, bool>("SELECT EXISTS (SELECT 1 FROM sites WHERE site_id = $1)")
            .bind(site_id)
            .fetch_one(&self.pool)
            .await
            .with_context(|| format!("check site {site_id}"))
    }
}
