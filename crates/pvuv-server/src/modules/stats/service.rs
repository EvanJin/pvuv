use chrono::{Duration, Utc};

use crate::http::error::ApiError;
use crate::modules::site::repository::SiteRepository;
use crate::modules::stats::domain::{Overview, OverviewQuery};
use crate::modules::stats::repository::StatsRepository;

/// 统计查询服务：站点存在性校验 + 时间窗计算 + 组装响应。
#[derive(Debug, Clone)]
pub struct StatsService {
    sites: SiteRepository,
    stats: StatsRepository,
}

impl StatsService {
    pub fn new(sites: SiteRepository, stats: StatsRepository) -> Self {
        Self { sites, stats }
    }

    /// 站点不存在返回 404，而不是一组全 0 的数据：前端需要区分「没流量」和「站点 ID 填错了」。
    pub async fn overview(&self, site_id: &str, query: &OverviewQuery) -> Result<Overview, ApiError> {
        if !self.sites.exists(site_id).await? {
            return Err(ApiError::NotFound("site"));
        }
        let days = query.days();
        let since = Utc::now() - Duration::days(i64::from(days));
        let counts = self.stats.overview(site_id, since).await?;
        Ok(Overview {
            site_id: site_id.to_owned(),
            period_days: days,
            pageviews: counts.pageviews,
            visitors: counts.visitors,
            excluded_pageviews: counts.excluded_pageviews,
        })
    }
}
