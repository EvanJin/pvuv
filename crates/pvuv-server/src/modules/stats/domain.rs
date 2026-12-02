use serde::{Deserialize, Serialize};

/// 站点概览（线上字段 snake_case）。
#[derive(Debug, Clone, Serialize)]
pub struct Overview {
    pub site_id: String,
    pub period_days: u32,
    /// 判定为 clean 的浏览量。
    pub pageviews: i64,
    /// 判定为 clean 的去重访客数。
    pub visitors: i64,
    /// 被判为 suspect/bot/crawler、未计入上面两项的浏览量，用于流量质量展示。
    pub excluded_pageviews: i64,
}

/// 概览查询参数。
#[derive(Debug, Clone, Deserialize)]
pub struct OverviewQuery {
    /// 统计最近多少天，默认 7，上限 366。
    pub period_days: Option<u32>,
}

/// 仓储层返回的原始计数。
#[derive(Debug, Clone, sqlx::FromRow)]
pub struct OverviewCounts {
    pub pageviews: i64,
    pub visitors: i64,
    pub excluded_pageviews: i64,
}

impl OverviewQuery {
    const DEFAULT_DAYS: u32 = 7;
    /// 上限一年：再长的区间应当走预聚合表，扫原始事件会拖垮数据库。
    const MAX_DAYS: u32 = 366;

    /// 归一化后的天数：缺省取默认值，越界夹到 [1, MAX_DAYS]。
    pub fn days(&self) -> u32 {
        self.period_days
            .unwrap_or(Self::DEFAULT_DAYS)
            .clamp(1, Self::MAX_DAYS)
    }
}
