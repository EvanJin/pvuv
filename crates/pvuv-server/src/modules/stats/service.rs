use chrono::{DateTime, Duration, NaiveDate, Utc};

use crate::http::error::ApiError;
use crate::modules::auth::domain::User;
use crate::modules::site::service::SiteService;
use crate::modules::stats::domain::{DailyPoint, Overview, PageRow, QualityRow, SourceRow, StatsQuery};
use crate::modules::stats::repository::StatsRepository;

/// 看板查询服务：先校验站点归属（经 `SiteService`，归属规则只在站点域定义一次），再算时间窗查询。
#[derive(Debug, Clone)]
pub struct StatsService {
    sites: SiteService,
    stats: StatsRepository,
}

impl StatsService {
    pub fn new(sites: SiteService, stats: StatsRepository) -> Self {
        Self { sites, stats }
    }

    pub async fn overview(&self, user: &User, site_id: &str, query: &StatsQuery) -> Result<Overview, ApiError> {
        self.sites.require_owned(user, site_id).await?;
        Ok(self.stats.overview(site_id, Self::since(query)).await?)
    }

    /// 趋势：含今天在内往回 `days` 天，按 UTC 日期。
    pub async fn daily(&self, user: &User, site_id: &str, query: &StatsQuery) -> Result<Vec<DailyPoint>, ApiError> {
        self.sites.require_owned(user, site_id).await?;
        let to = Utc::now().date_naive();
        let from = to - Duration::days(i64::from(query.days()) - 1);
        Ok(self.stats.daily(site_id, from, to).await?)
    }

    pub async fn pages(&self, user: &User, site_id: &str, query: &StatsQuery) -> Result<Vec<PageRow>, ApiError> {
        self.sites.require_owned(user, site_id).await?;
        Ok(self.stats.top_pages(site_id, Self::since(query)).await?)
    }

    pub async fn sources(&self, user: &User, site_id: &str, query: &StatsQuery) -> Result<Vec<SourceRow>, ApiError> {
        self.sites.require_owned(user, site_id).await?;
        Ok(self.stats.top_sources(site_id, Self::since(query)).await?)
    }

    pub async fn quality(&self, user: &User, site_id: &str, query: &StatsQuery) -> Result<Vec<QualityRow>, ApiError> {
        self.sites.require_owned(user, site_id).await?;
        Ok(self.stats.quality(site_id, Self::since(query)).await?)
    }

    /// 与 [`Self::daily`] 同一个窗口起点（UTC 当天零点往回 `days - 1` 天），各接口的数字才对得上。
    fn since(query: &StatsQuery) -> DateTime<Utc> {
        let from: NaiveDate = Utc::now().date_naive() - Duration::days(i64::from(query.days()) - 1);
        from.and_hms_opt(0, 0, 0).unwrap_or_default().and_utc()
    }
}
