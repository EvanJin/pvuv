use sea_orm::entity::prelude::*;

use crate::entity::audit::AuditedEntity;

/// 站点（`t_sites`）：一个站点可绑定多个域名 / 子域名（`allowed_domains` 白名单，防 site_id 被别人盗用）。
/// 变更后要同步到边缘 KV（`SITE_CONFIG`，key = `site:{site_id}`），见 `SiteService`。
#[sea_orm::model]
#[derive(Clone, Debug, PartialEq, Eq, DeriveEntityModel)]
#[sea_orm(table_name = "t_sites")]
pub struct Model {
    /// 雪花 ID：库内主键，不出现在接口上（对外认 `site_id`）。
    #[sea_orm(primary_key, auto_increment = false)]
    pub id: i64,
    /// 嵌在采集代码里的公开标识，8 位字母数字（`SiteIdGenerator`）；库里有 CHECK 兜底。
    /// 唯一约束含已删除的站点：删掉的 ID 不会再发给别人，旧页面上残留的采集代码不会把数据记到新站点头上。
    #[sea_orm(unique)]
    pub site_id: String,
    pub name: String,
    pub allowed_domains: Vec<String>,
    /// 归属账号（`t_users.id`）。
    pub user_id: i64,
    pub created_at: i64,
    pub updated_at: i64,
    /// 0 = 未删除。删除时边缘 KV 里同步移除，采集即停。
    pub deleted_at: i64,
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
