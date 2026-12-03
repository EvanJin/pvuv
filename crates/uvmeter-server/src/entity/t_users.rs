use sea_orm::entity::prelude::*;

use crate::entity::audit::AuditedEntity;

/// 控制台账号（`t_users`）。只支持 Google 登录：`google_sub` 是 id_token 的 `sub`，邮箱可能变、`sub` 不会，按它认人。
/// 别的表的 `user_id` 都指向这里的 `id`。
#[sea_orm::model]
#[derive(Clone, Debug, PartialEq, Eq, DeriveEntityModel)]
#[sea_orm(table_name = "t_users")]
pub struct Model {
    /// 雪花 ID（`SnowflakeGenerator`），应用侧生成。
    #[sea_orm(primary_key, auto_increment = false)]
    pub id: i64,
    /// 唯一约束含已软删除的账号：被删的账号用同一个 Google 账号登录不会复活，也不会另建新号。
    #[sea_orm(unique)]
    pub google_sub: String,
    pub email: String,
    pub name: Option<String>,
    pub avatar_url: Option<String>,
    /// 最近一次登录（Unix 毫秒）。
    pub last_login_at: i64,
    pub created_at: i64,
    pub updated_at: i64,
    /// 0 = 未删除。被删的账号拿着旧会话也进不来（`SessionRepository::find_user` 只认活账号）。
    pub deleted_at: i64,
    /// 取「令牌对应的账号」时要 join 会话（`SessionRepository::find_user`）。
    #[sea_orm(has_many)]
    pub sessions: HasMany<super::t_sessions::Entity>,
}

impl ActiveModelBehavior for ActiveModel {}

impl AuditedEntity for Entity {
    fn updated_at() -> Column {
        Column::UpdatedAt
    }

    fn deleted_at() -> Column {
        Column::DeletedAt
    }
}
