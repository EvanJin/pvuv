use anyhow::Context;
use sea_orm::sea_query::OnConflict;
use sea_orm::{ActiveValue, DatabaseConnection, EntityTrait, TryInsertResult};
use uvmeter_infra::google::GoogleIdClaims;
use uvmeter_infra::snowflake::{SnowflakeGenerator, SnowflakeId};

use crate::entity::audit::{AuditedEntity, DbClock};
use crate::entity::t_users;
use crate::modules::auth::domain::User;

/// 账号表（`t_users`）访问。
#[derive(Debug, Clone)]
pub struct UserRepository {
    db: DatabaseConnection,
    ids: SnowflakeGenerator,
}

impl UserRepository {
    pub fn new(db: DatabaseConnection, ids: SnowflakeGenerator) -> Self {
        Self { db, ids }
    }

    /// 按 Google `sub` 认人：存在则刷新资料、最近登录时间与 `updated_at`，不存在则建号。邮箱以 Google 当下给的为准。
    ///
    /// 已软删除的账号不复活：冲突更新带 `WHERE deleted_at = 0`，命中被删账号时什么都不改、也不返回行，
    /// 这里回 `None`，由调用方拒绝登录。冲突时预先发的雪花 ID 用不上，丢掉即可（ID 不要求连续）。
    pub async fn upsert_google(&self, claims: &GoogleIdClaims) -> anyhow::Result<Option<User>> {
        let account = t_users::ActiveModel {
            id: ActiveValue::Set(self.ids.next_id()),
            google_sub: ActiveValue::Set(claims.sub.clone()),
            email: ActiveValue::Set(claims.email.clone()),
            name: ActiveValue::Set(claims.name.clone()),
            avatar_url: ActiveValue::Set(claims.picture.clone()),
            ..Default::default()
        };
        let on_conflict = OnConflict::column(t_users::Column::GoogleSub)
            .update_columns([t_users::Column::Email, t_users::Column::Name, t_users::Column::AvatarUrl])
            .value(t_users::Column::LastLoginAt, DbClock::now_ms())
            .value(t_users::Column::UpdatedAt, DbClock::now_ms())
            .action_and_where(t_users::Entity::alive())
            .to_owned();
        let result = t_users::Entity::insert(account)
            .on_conflict(on_conflict)
            .try_insert()
            .exec_with_returning(&self.db)
            .await
            .context("upsert google user")?;
        Ok(match result {
            TryInsertResult::Inserted(model) => Some(User::from(model)),
            TryInsertResult::Empty | TryInsertResult::Conflicted => None,
        })
    }
}

/// 表行 → 接口上的账号。只取线上契约里的字段（`User` 见 `auth/domain.rs`）。
impl From<t_users::Model> for User {
    fn from(model: t_users::Model) -> Self {
        Self {
            user_id: SnowflakeId(model.id),
            email: model.email,
            name: model.name,
            avatar_url: model.avatar_url,
        }
    }
}
