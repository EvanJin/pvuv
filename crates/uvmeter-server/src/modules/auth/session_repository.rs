use anyhow::Context;
use sea_orm::{ActiveValue, ColumnTrait, DatabaseConnection, EntityTrait, QueryFilter};
use uvmeter_infra::snowflake::SnowflakeGenerator;

use crate::entity::audit::{AuditedEntity, DbClock};
use crate::entity::{t_sessions, t_users};
use crate::modules::auth::domain::User;

/// 会话表（`t_sessions`）访问。
#[derive(Debug, Clone)]
pub struct SessionRepository {
    db: DatabaseConnection,
    ids: SnowflakeGenerator,
}

impl SessionRepository {
    pub fn new(db: DatabaseConnection, ids: SnowflakeGenerator) -> Self {
        Self { db, ids }
    }

    /// 开会话。`user_id` 是 `t_users.id`，`expires_at_ms` 是过期时刻（Unix 毫秒）。
    pub async fn create(&self, token_hash: &str, user_id: i64, expires_at_ms: i64) -> anyhow::Result<()> {
        let session = t_sessions::ActiveModel {
            id: ActiveValue::Set(self.ids.next_id()),
            token_hash: ActiveValue::Set(token_hash.to_owned()),
            user_id: ActiveValue::Set(user_id),
            expires_at: ActiveValue::Set(expires_at_ms),
            ..Default::default()
        };
        t_sessions::Entity::insert(session)
            .exec_without_returning(&self.db)
            .await
            .context("create session")?;
        Ok(())
    }

    /// 取会话对应的账号：会话未过期、未登出（未软删除），账号也未被删除，三者缺一不可。
    /// 过期与当前时刻都按库里的时钟比较（[`DbClock`]）。
    pub async fn find_user(&self, token_hash: &str) -> anyhow::Result<Option<User>> {
        let user = t_users::Entity::find()
            .inner_join(t_sessions::Entity)
            .filter(t_sessions::Column::TokenHash.eq(token_hash))
            // ColumnTrait::gt 只收值，比较库里的「现在」要走 sea-query 的表达式版；不整体导入 ExprTrait，
            // 免得与 ColumnTrait 的 eq / gt 同名方法冲突
            .filter(sea_orm::sea_query::ExprTrait::gt(
                t_sessions::Column::ExpiresAt.into_expr(),
                DbClock::now_ms(),
            ))
            .filter(t_sessions::Entity::alive())
            .filter(t_users::Entity::alive())
            .one(&self.db)
            .await
            .context("find session user")?;
        Ok(user.map(User::from))
    }

    /// 登出：软删除这条会话（不做物理删除）。幂等：已登出或不存在都不报错。
    pub async fn revoke(&self, token_hash: &str) -> anyhow::Result<()> {
        t_sessions::Entity::soft_delete()
            .filter(t_sessions::Column::TokenHash.eq(token_hash))
            .exec(&self.db)
            .await
            .context("revoke session")?;
        Ok(())
    }
}
