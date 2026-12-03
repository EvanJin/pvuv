use chrono::NaiveDate;
use sea_orm::FromQueryResult;
use serde::{Deserialize, Serialize};

/// 看板查询参数（各统计接口共用）。
#[derive(Debug, Clone, Deserialize)]
pub struct StatsQuery {
    /// 统计最近多少天，默认 7，上限 366。
    pub period_days: Option<u32>,
}

/// 概览。除 `excluded_pageviews` 外都只算判定为 clean 的流量。
#[derive(Debug, Clone, Serialize, FromQueryResult)]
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
#[derive(Debug, Clone, Serialize, FromQueryResult)]
pub struct DailyPoint {
    pub date: NaiveDate,
    pub pageviews: i64,
    pub visitors: i64,
    pub excluded_pageviews: i64,
}

/// Top 页面。
#[derive(Debug, Clone, Serialize, FromQueryResult)]
pub struct PageRow {
    pub hostname: String,
    pub path: String,
    pub pageviews: i64,
    pub visitors: i64,
}

/// 来源：有 utm_source 用它，否则用来源域名，都没有（或站内跳转）记为 `(direct)`。
#[derive(Debug, Clone, Serialize, FromQueryResult)]
pub struct SourceRow {
    pub source: String,
    pub pageviews: i64,
    pub visitors: i64,
}

/// 流量质量：各判定的浏览量。
#[derive(Debug, Clone, Serialize, FromQueryResult)]
pub struct QualityRow {
    pub verdict: String,
    pub pageviews: i64,
}

/// 「为什么不算人」的明细（设计稿 04 · Traffic quality 下方三栏，2026-12-03 起替代原来的 SOON 行）。
///
/// 爬虫给名字；bot / suspect 不给名字（它们伪装成浏览器），只给「靠哪些信号抓到的」和「从哪个网络来的」。
#[derive(Debug, Clone, Serialize)]
pub struct ExclusionBreakdown {
    /// 按名字归并的爬虫浏览量，降序；认不出名字的与名次之外的并成最后一行「其他」。
    pub crawlers: Vec<CrawlerRow>,
    /// 每个信号在 bot / suspect 浏览量里命中的次数。一次访问可命中多个信号，所以各行之和大于总数。
    pub signals: Vec<SignalRow>,
    /// bot / suspect 浏览量按来源网络（ASN）归并，降序；名次之外的并成最后一行。
    pub networks: Vec<NetworkRow>,
}

/// 一个爬虫（或「其他爬虫」）的浏览量。
#[derive(Debug, Clone, Serialize)]
pub struct CrawlerRow {
    /// 爬虫名，如 `Googlebot`；`None` = 其他爬虫（名录里没有的，或名次之外的）。
    pub name: Option<String>,
    /// 运营方，如 `Google Search`；其他爬虫为 `None`。
    pub operator: Option<String>,
    pub pageviews: i64,
}

/// 一个信号在被排除流量里的命中次数，按判定拆开。
#[derive(Debug, Clone, Serialize)]
pub struct SignalRow {
    /// 信号键，`BotFlags` 位名的小写，如 `sec_fetch_missing`（前端据此取文案；不认识的键原样显示）。
    pub signal: String,
    /// 硬信号：单独命中就判 bot。
    pub hard: bool,
    pub bot_pageviews: i64,
    pub suspect_pageviews: i64,
}

/// 一个来源网络（或「其他网络」）的 bot / suspect 浏览量。
#[derive(Debug, Clone, Serialize)]
pub struct NetworkRow {
    /// 是否为名次之外归并出来的「其他网络」行。
    pub is_other: bool,
    /// AS 号；边缘没拿到时为 `None`（本地 wrangler dev 之类）。
    pub asn: Option<i64>,
    /// 网络运营方（Cloudflare 给的 `asOrganization`）。
    pub as_organization: Option<String>,
    /// 是否属于数据中心 / 云厂商（与打分器的 `DATACENTER_ASN` 信号同一份清单）。
    pub datacenter: bool,
    pub bot_pageviews: i64,
    pub suspect_pageviews: i64,
}

/// 仓储层的原始行：某个 User-Agent 的爬虫浏览量（名次之外的已归并，`user_agent` 为 `None`）。
#[derive(Debug, Clone, FromQueryResult)]
pub struct CrawlerUaRow {
    pub user_agent: Option<String>,
    pub pageviews: i64,
}

/// 仓储层的原始行：某个信号位的命中次数。
#[derive(Debug, Clone, FromQueryResult)]
pub struct SignalCountRow {
    pub bit: i64,
    pub bot_pageviews: i64,
    pub suspect_pageviews: i64,
}

/// 仓储层的原始行：某个网络的 bot / suspect 浏览量（`datacenter` 由服务层补）。
#[derive(Debug, Clone, FromQueryResult)]
pub struct NetworkCountRow {
    pub is_other: bool,
    pub asn: Option<i64>,
    pub as_organization: Option<String>,
    pub bot_pageviews: i64,
    pub suspect_pageviews: i64,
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
