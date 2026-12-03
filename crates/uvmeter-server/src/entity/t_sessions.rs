use sea_orm::entity::prelude::*;

use crate::entity::audit::AuditedEntity;

/// 登录会话（`t_sessions`）。cookie 里是随机令牌，库里只存它的 SHA-256：库泄露也拿不到可用的会话。
/// 选不透明令牌而不是 JWT：控制台请求量小，每次查一次库换来随时可吊销（登出、封号立即生效）。
#[sea_orm::model]
#[derive(Clone, Debug, PartialEq, Eq, DeriveEntityModel)]
#[sea_orm(table_name = "t_sessions")]
pub struct Model {
    /// 雪花 ID。
    #[sea_orm(primary_key, auto_increment = false)]
    pub id: i64,
    #[sea_orm(unique)]
    pub token_hash: String,
    /// `t_users.id`。
    pub user_id: i64,
    /// 过期时刻（Unix 毫秒）。
    pub expires_at: i64,
    pub created_at: i64,
    pub updated_at: i64,
    /// 0 = 有效。登出 = 软删除这一行：令牌哈希留在库里，但校验只认未删除的，登出立即生效。
    pub deleted_at: i64,
    #[sea_orm(belongs_to, from = "user_id", to = "id")]
    pub user: BelongsTo<super::t_users::Entity>,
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
