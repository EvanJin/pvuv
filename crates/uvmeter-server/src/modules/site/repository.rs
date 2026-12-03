use anyhow::Context;
use sqlx::{PgConnection, PgPool, Postgres, Transaction};

use crate::modules::site::domain::{Site, SiteInput};

/// 站点表访问。所有查询都带上归属账号，越权读写在 SQL 层就不可能发生。
#[derive(Debug, Clone)]
pub struct SiteRepository {
    pool: PgPool,
}

impl SiteRepository {
    /// 返回列清单。各查询用 `format!` 拼进这个常量，所以要包 `AssertSqlSafe`：拼接的只有常量，没有外部输入。
    const COLUMNS: &'static str = "site_id, name, allowed_domains, created_at";

    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    /// 开事务：写库与同步边缘 KV 要么都成，要么都不成（见 `SiteService`）。
    pub async fn begin(&self) -> anyhow::Result<Transaction<'static, Postgres>> {
        self.pool.begin().await.context("begin site transaction")
    }

    pub async fn list_owned(&self, owner_id: &str) -> anyhow::Result<Vec<Site>> {
        sqlx::query_as::<_, Site>(sqlx::AssertSqlSafe(format!(
            "SELECT {} FROM sites WHERE owner_user_id = $1::uuid ORDER BY created_at",
            Self::COLUMNS
        )))
        .bind(owner_id)
        .fetch_all(&self.pool)
        .await
        .context("list sites")
    }

    pub async fn find_owned(&self, site_id: &str, owner_id: &str) -> anyhow::Result<Option<Site>> {
        sqlx::query_as::<_, Site>(sqlx::AssertSqlSafe(format!(
            "SELECT {} FROM sites WHERE site_id = $1 AND owner_user_id = $2::uuid",
            Self::COLUMNS
        )))
        .bind(site_id)
        .bind(owner_id)
        .fetch_optional(&self.pool)
        .await
        .with_context(|| format!("find site {site_id}"))
    }

    /// 插入；站点 ID 撞了返回 `None`，由调用方换一个重试。
    pub async fn insert(
        &self,
        conn: &mut PgConnection,
        site_id: &str,
        owner_id: &str,
        input: &SiteInput,
    ) -> anyhow::Result<Option<Site>> {
        sqlx::query_as::<_, Site>(sqlx::AssertSqlSafe(format!(
            "INSERT INTO sites (site_id, name, allowed_domains, owner_user_id) VALUES ($1, $2, $3, $4::uuid) \
             ON CONFLICT (site_id) DO NOTHING RETURNING {}",
            Self::COLUMNS
        )))
        .bind(site_id)
        .bind(&input.name)
        .bind(&input.allowed_domains)
        .bind(owner_id)
        .fetch_optional(conn)
        .await
        .context("insert site")
    }

    pub async fn update(
        &self,
        conn: &mut PgConnection,
        site_id: &str,
        owner_id: &str,
        input: &SiteInput,
    ) -> anyhow::Result<Option<Site>> {
        sqlx::query_as::<_, Site>(sqlx::AssertSqlSafe(format!(
            "UPDATE sites SET name = $3, allowed_domains = $4 \
             WHERE site_id = $1 AND owner_user_id = $2::uuid RETURNING {}",
            Self::COLUMNS
        )))
        .bind(site_id)
        .bind(owner_id)
        .bind(&input.name)
        .bind(&input.allowed_domains)
        .fetch_optional(conn)
        .await
        .with_context(|| format!("update site {site_id}"))
    }

    /// 删除站点。事件按站点 ID 留在分区表里，随保留期自然过期，不在这里同步删（大表删除很慢）。
    pub async fn delete(&self, conn: &mut PgConnection, site_id: &str, owner_id: &str) -> anyhow::Result<bool> {
        let result = sqlx::query("DELETE FROM sites WHERE site_id = $1 AND owner_user_id = $2::uuid")
            .bind(site_id)
            .bind(owner_id)
            .execute(conn)
            .await
            .with_context(|| format!("delete site {site_id}"))?;
        Ok(result.rows_affected() > 0)
    }
}
