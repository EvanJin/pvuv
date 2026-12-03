use anyhow::Context;
use chrono::DateTime;
use sea_orm::{
    ActiveValue, ColumnTrait, ConnectionTrait, DatabaseConnection, DatabaseTransaction, EntityTrait, QueryFilter,
    QueryOrder, TransactionTrait, TryInsertResult,
};
use uvmeter_infra::snowflake::SnowflakeGenerator;

use crate::entity::audit::AuditedEntity;
use crate::entity::t_sites;
use crate::modules::site::domain::{Site, SiteInput};

/// 站点表（`t_sites`）访问。所有查询都带上归属账号与「未删除」，越权读写和读到已删站点在查询层就不可能发生。
///
/// 写方法接受任意连接（`ConnectionTrait`）：`SiteService` 在事务里调用，写库与同步边缘 KV 要么都成要么都不成。
#[derive(Debug, Clone)]
pub struct SiteRepository {
    db: DatabaseConnection,
    ids: SnowflakeGenerator,
}

impl SiteRepository {
    pub fn new(db: DatabaseConnection, ids: SnowflakeGenerator) -> Self {
        Self { db, ids }
    }

    /// 开事务（见 `SiteService` 的写入顺序说明）。
    pub async fn begin(&self) -> anyhow::Result<DatabaseTransaction> {
        self.db.begin().await.context("begin site transaction")
    }

    /// 账号名下的站点，按创建先后。
    pub async fn list_owned(&self, user_id: i64) -> anyhow::Result<Vec<Site>> {
        let rows = t_sites::Entity::find()
            .filter(t_sites::Column::UserId.eq(user_id))
            .filter(t_sites::Entity::alive())
            .order_by_asc(t_sites::Column::CreatedAt)
            .order_by_asc(t_sites::Column::Id)
            .all(&self.db)
            .await
            .context("list sites")?;
        Ok(rows.into_iter().map(Site::from).collect())
    }

    pub async fn find_owned(&self, site_id: &str, user_id: i64) -> anyhow::Result<Option<Site>> {
        let row = t_sites::Entity::find()
            .filter(t_sites::Column::SiteId.eq(site_id))
            .filter(t_sites::Column::UserId.eq(user_id))
            .filter(t_sites::Entity::alive())
            .one(&self.db)
            .await
            .with_context(|| format!("find site {site_id}"))?;
        Ok(row.map(Site::from))
    }

    /// 插入；站点 ID 撞了（含已删除站点占用的 ID）返回 `None`，由调用方换一个重试。
    pub async fn insert<C: ConnectionTrait>(
        &self,
        conn: &C,
        site_id: &str,
        user_id: i64,
        input: &SiteInput,
    ) -> anyhow::Result<Option<Site>> {
        let site = t_sites::ActiveModel {
            id: ActiveValue::Set(self.ids.next_id()),
            site_id: ActiveValue::Set(site_id.to_owned()),
            name: ActiveValue::Set(input.name.clone()),
            allowed_domains: ActiveValue::Set(input.allowed_domains.clone()),
            user_id: ActiveValue::Set(user_id),
            ..Default::default()
        };
        let result = t_sites::Entity::insert(site)
            .on_conflict_do_nothing_on([t_sites::Column::SiteId])
            .exec_with_returning(conn)
            .await
            .context("insert site")?;
        Ok(match result {
            TryInsertResult::Inserted(model) => Some(Site::from(model)),
            TryInsertResult::Empty | TryInsertResult::Conflicted => None,
        })
    }

    /// 改名称与域名；站点不存在、不归该账号或已删除时返回 `None`。
    pub async fn update<C: ConnectionTrait>(
        &self,
        conn: &C,
        site_id: &str,
        user_id: i64,
        input: &SiteInput,
    ) -> anyhow::Result<Option<Site>> {
        let changes = t_sites::ActiveModel {
            name: ActiveValue::Set(input.name.clone()),
            allowed_domains: ActiveValue::Set(input.allowed_domains.clone()),
            ..Default::default()
        };
        let updated = t_sites::Entity::touched(t_sites::Entity::update_many())
            .set(changes)
            .filter(t_sites::Column::SiteId.eq(site_id))
            .filter(t_sites::Column::UserId.eq(user_id))
            .filter(t_sites::Entity::alive())
            .exec_with_returning(conn)
            .await
            .with_context(|| format!("update site {site_id}"))?;
        Ok(updated.into_iter().next().map(Site::from))
    }

    /// 软删除站点（不做物理删除）。返回是否真有一行被删（不存在、不归该账号或早已删除都是 `false`）。
    /// 事件按站点 ID 留在分区表里，随保留期整月分区清理，不在这里动。
    pub async fn delete<C: ConnectionTrait>(&self, conn: &C, site_id: &str, user_id: i64) -> anyhow::Result<bool> {
        let result = t_sites::Entity::soft_delete()
            .filter(t_sites::Column::SiteId.eq(site_id))
            .filter(t_sites::Column::UserId.eq(user_id))
            .exec(conn)
            .await
            .with_context(|| format!("delete site {site_id}"))?;
        Ok(result.rows_affected > 0)
    }
}

/// 表行 → 接口上的站点：毫秒时间戳转成 `DateTime`（接口上输出 ISO 字符串，与改造前一致）。
impl From<t_sites::Model> for Site {
    fn from(model: t_sites::Model) -> Self {
        Self {
            site_id: model.site_id,
            name: model.name,
            allowed_domains: model.allowed_domains,
            created_at: DateTime::from_timestamp_millis(model.created_at).unwrap_or_default(),
        }
    }
}
