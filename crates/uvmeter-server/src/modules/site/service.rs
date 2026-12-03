use tracing::error;

use crate::http::error::ApiError;
use crate::modules::auth::domain::User;
use crate::modules::site::domain::{Site, SiteIdGenerator, SiteInput};
use crate::modules::site::edge_publisher::SiteEdgePublisher;
use crate::modules::site::error::SiteError;
use crate::modules::site::site_repository::SiteRepository;

/// 站点业务：增删改查 + 边缘同步。
///
/// 写操作的顺序是「事务内写库 → 同步边缘 KV → 提交」：KV 失败就回滚，库与边缘不会出现一边有一边没有。
/// 剩下的窗口只有「KV 成功、提交失败」，概率极低，且后果只是边缘多认一个站点（删除时同理反过来）。
#[derive(Debug, Clone)]
pub struct SiteService {
    repo: SiteRepository,
    edge: SiteEdgePublisher,
}

impl SiteService {
    /// 生成的站点 ID 撞车时的重试次数。62^8 的空间里撞一次都几乎不可能，3 次足够。
    const ID_ATTEMPTS: usize = 3;

    pub fn new(repo: SiteRepository, edge: SiteEdgePublisher) -> Self {
        Self { repo, edge }
    }

    pub async fn list(&self, user: &User) -> Result<Vec<Site>, ApiError> {
        Ok(self.repo.list_owned(user.user_id.0).await?)
    }

    /// 取当前账号名下的站点；不存在、不属于他或已删除都回 404。统计等其他模块也经它做归属校验。
    pub async fn require_owned(&self, user: &User, site_id: &str) -> Result<Site, ApiError> {
        self.repo
            .find_owned(site_id, user.user_id.0)
            .await?
            .ok_or_else(|| SiteError::NotFound.into())
    }

    pub async fn create(&self, user: &User, input: SiteInput) -> Result<Site, ApiError> {
        let input = input.normalized()?;
        let tx = self.repo.begin().await?;
        let mut created = None;
        for _ in 0..Self::ID_ATTEMPTS {
            created = self
                .repo
                .insert(&tx, &SiteIdGenerator::generate(), user.user_id.0, &input)
                .await?;
            if created.is_some() {
                break;
            }
        }
        let site = created.ok_or_else(|| anyhow::anyhow!("could not allocate a unique site id"))?;
        self.publish(&site).await?;
        tx.commit().await?;
        Ok(site)
    }

    pub async fn update(&self, user: &User, site_id: &str, input: SiteInput) -> Result<Site, ApiError> {
        let input = input.normalized()?;
        let tx = self.repo.begin().await?;
        let site = self
            .repo
            .update(&tx, site_id, user.user_id.0, &input)
            .await?
            .ok_or(SiteError::NotFound)?;
        self.publish(&site).await?;
        tx.commit().await?;
        Ok(site)
    }

    /// 删除站点：库里软删除（不做物理删除），边缘 KV 里移除，采集即停。
    pub async fn delete(&self, user: &User, site_id: &str) -> Result<(), ApiError> {
        let tx = self.repo.begin().await?;
        if !self.repo.delete(&tx, site_id, user.user_id.0).await? {
            return Err(SiteError::NotFound.into());
        }
        if let Err(err) = self.edge.remove(site_id).await {
            error!(error = ?err, %site_id, "remove site from edge failed");
            return Err(SiteError::EdgeSyncFailed.into());
        }
        tx.commit().await?;
        Ok(())
    }

    async fn publish(&self, site: &Site) -> Result<(), ApiError> {
        if let Err(err) = self.edge.publish(site).await {
            error!(error = ?err, site_id = %site.site_id, "publish site to edge failed");
            return Err(SiteError::EdgeSyncFailed.into());
        }
        Ok(())
    }
}
