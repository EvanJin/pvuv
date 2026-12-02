use anyhow::Context;
use chrono::{DateTime, Utc};
use sqlx::PgPool;

use crate::infra::google::GoogleIdClaims;
use crate::modules::auth::domain::User;

/// 账号表访问。
#[derive(Debug, Clone)]
pub struct UserRepository {
    pool: PgPool,
}

/// 会话表访问。
#[derive(Debug, Clone)]
pub struct SessionRepository {
    pool: PgPool,
}

impl UserRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    /// 按 Google `sub` 认人：存在则刷新资料与最近登录时间，不存在则建号。邮箱以 Google 当下给的为准。
    pub async fn upsert_google(&self, claims: &GoogleIdClaims) -> anyhow::Result<User> {
        sqlx::query_as::<_, User>(
            "INSERT INTO users (google_sub, email, name, avatar_url) VALUES ($1, $2, $3, $4) \
             ON CONFLICT (google_sub) DO UPDATE SET \
                email = EXCLUDED.email, name = EXCLUDED.name, avatar_url = EXCLUDED.avatar_url, last_login_at = now() \
             RETURNING user_id::text AS user_id, email, name, avatar_url",
        )
        .bind(&claims.sub)
        .bind(&claims.email)
        .bind(&claims.name)
        .bind(&claims.picture)
        .fetch_one(&self.pool)
        .await
        .context("upsert google user")
    }
}

impl SessionRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    pub async fn create(&self, token_hash: &str, user_id: &str, expires_at: DateTime<Utc>) -> anyhow::Result<()> {
        sqlx::query("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2::uuid, $3)")
            .bind(token_hash)
            .bind(user_id)
            .bind(expires_at)
            .execute(&self.pool)
            .await
            .context("create session")?;
        Ok(())
    }

    /// 取未过期会话对应的用户。
    pub async fn find_user(&self, token_hash: &str) -> anyhow::Result<Option<User>> {
        sqlx::query_as::<_, User>(
            "SELECT u.user_id::text AS user_id, u.email, u.name, u.avatar_url \
             FROM sessions s JOIN users u ON u.user_id = s.user_id \
             WHERE s.token_hash = $1 AND s.expires_at > now()",
        )
        .bind(token_hash)
        .fetch_optional(&self.pool)
        .await
        .context("find session user")
    }

    pub async fn delete(&self, token_hash: &str) -> anyhow::Result<()> {
        sqlx::query("DELETE FROM sessions WHERE token_hash = $1")
            .bind(token_hash)
            .execute(&self.pool)
            .await
            .context("delete session")?;
        Ok(())
    }
}
