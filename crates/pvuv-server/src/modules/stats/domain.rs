use chrono::NaiveDate;
use serde::{Deserialize, Serialize};

/// 看板查询参数（各统计接口共用）。
#[derive(Debug, Clone, Deserialize)]
pub struct StatsQuery {
    /// 统计最近多少天，默认 7，上限 366。
    pub period_days: Option<u32>,
}

/// 概览。除 `excluded_pageviews` 外都只算判定为 clean 的流量。
#[derive(Debug, Clone, Serialize, sqlx::FromRow)]
pub struct Overview {
    pub pageviews: i64,
    pub visitors: i64,
    pub sessions: i64,
    /// 平均可见停留（毫秒），来自 page_leave 事件；还没有离开事件时为空。
    pub avg_duration_ms: Option<i64>,
    /// 被判为 suspect / bot / crawler、未计入上面各项的浏览量。
    pub excluded_pageviews: i64,
}

/// 按天的趋势点（UTC 日期）。
#[derive(Debug, Clone, Serialize, sqlx::FromRow)]
pub struct DailyPoint {
    pub date: NaiveDate,
    pub pageviews: i64,
    pub visitors: i64,
    pub excluded_pageviews: i64,
}

/// Top 页面。
#[derive(Debug, Clone, Serialize, sqlx::FromRow)]
pub struct PageRow {
    pub hostname: String,
    pub path: String,
    pub pageviews: i64,
    pub visitors: i64,
}

/// 来源：有 utm_source 用它，否则用来源域名，都没有（或站内跳转）记为 `(direct)`。
#[derive(Debug, Clone, Serialize, sqlx::FromRow)]
pub struct SourceRow {
    pub source: String,
    pub pageviews: i64,
    pub visitors: i64,
}

/// 流量质量：各判定的浏览量。
#[derive(Debug, Clone, Serialize, sqlx::FromRow)]
pub struct QualityRow {
    pub verdict: String,
    pub pageviews: i64,
}

impl StatsQuery {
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
