use anyhow::Context;
use chrono::{DateTime, Duration, NaiveDate, Utc};
use sea_orm::sea_query::{
    Alias, Asterisk, CommonTableExpression, Condition, Expr, ExprTrait, Func, FunctionCall, IntoIden, Order, Query,
    SelectStatement, TableRef, WindowStatement, WithClause,
};
use sea_orm::{DatabaseConnection, DbErr, FromQueryResult, StatementBuilder};

use crate::entity::audit::AuditedEntity;
use crate::entity::t_events::{Column as Ev, Entity as Events};
use crate::modules::stats::domain::{
    CrawlerUaRow, DailyPoint, NetworkCountRow, Overview, PageRow, QualityRow, SignalCountRow, SourceRow,
};

/// 看板查询。目前直接扫 `t_events`（按 site_id + event + ts 索引，月分区裁剪）；量上来后改读预聚合表，接口不变。
///
/// 口径：浏览量、访客、会话都只算 `verdict = 'clean'` 的 pageview；被排除的单独计数，供流量质量展示。
/// 与其他表同一规则，只读未软删除的行（`deleted_at = 0`）。
///
/// 全部用 sea-query 构造器（2026-12-03 用户定：统计查询也不写 SQL 字符串）。构造器里的字面量都会变成绑定参数，
/// 由此有一条坑：**GROUP BY 不能重复写含参数的表达式**（SELECT 与 GROUP BY 里会是两个不同的 `$n`，PG 认不出是同一个表达式），
/// 输出别名若与输入列同名，GROUP BY 又会解析成输入列。所以凡是要按「算出来的值」分组的，都先在一层 CTE 里算成普通列，
/// 外层再按列名分组（见 `daily` 的 `date`、`top_sources` 的 `source`、爬虫与网络的 `bucketed`）。
#[derive(Debug, Clone)]
pub struct StatsRepository {
    db: DatabaseConnection,
}

impl StatsRepository {
    /// Top 列表的条数。
    const TOP_LIMIT: u64 = 20;
    /// 爬虫按 UA 分组时单列的 UA 数：够覆盖常见爬虫的各种变体，又不让一次查询拉回成千上万行。
    const CRAWLER_UA_LIMIT: i64 = 500;
    /// 「Networks」栏单列的网络数（与设计稿一致：5 个 + 其他）。
    const NETWORK_TOP: i64 = 5;
    /// 从来源 URL 里取主机名（第 1 个捕获组）。PG 的 `substring(text, pattern)` 是正则版。
    const REFERRER_HOST_PATTERN: &'static str = "^[a-zA-Z][a-zA-Z0-9+.-]*://([^/:?#]+)";

    const PAGEVIEW: &'static str = "pageview";
    const PAGE_LEAVE: &'static str = "page_leave";
    const CLEAN: &'static str = "clean";
    const BOT: &'static str = "bot";
    const SUSPECT: &'static str = "suspect";
    const CRAWLER: &'static str = "crawler";

    pub fn new(db: DatabaseConnection) -> Self {
        Self { db }
    }

    pub async fn overview(&self, site_id: &str, since: DateTime<Utc>) -> anyhow::Result<Overview> {
        let clean_pageview = || Condition::all().add(Self::is_pageview()).add(Self::is_clean());
        let query = Query::select()
            .expr_as(Self::count_all().filter(clean_pageview()), "pageviews")
            .expr_as(Func::count_distinct(Expr::col(Ev::VisitorId)).filter(clean_pageview()), "visitors")
            .expr_as(Func::count_distinct(Expr::col(Ev::SessionId)).filter(clean_pageview()), "sessions")
            .expr_as(
                Expr::from(
                    Func::avg(Expr::col(Ev::DurationMs)).filter(
                        Condition::all()
                            .add(Expr::col(Ev::Event).eq(Self::PAGE_LEAVE))
                            .add(Self::is_clean()),
                    ),
                )
                .cast_as("bigint"),
                "avg_duration_ms",
            )
            .expr_as(Self::count_all().filter(Self::excluded_pageview()), "excluded_pageviews")
            .from(Events)
            .cond_where(Self::in_window(site_id, since))
            .and_where(Expr::col(Ev::Event).is_in([Self::PAGEVIEW, Self::PAGE_LEAVE]))
            .to_owned();
        // 不带 GROUP BY 的聚合恒有一行
        self.fetch_all::<Overview, _>(&query)
            .await
            .with_context(|| format!("overview for {site_id}"))?
            .into_iter()
            .next()
            .context("overview returned no row")
    }

    /// 按 UTC 天聚合，没有数据的天补 0（前端画折线不用自己补洞）。
    pub async fn daily(&self, site_id: &str, from: NaiveDate, to: NaiveDate) -> anyhow::Result<Vec<DailyPoint>> {
        // [from 零点, to 次日零点)
        let start = from.and_hms_opt(0, 0, 0).unwrap_or_default().and_utc();
        let end = (to + Duration::days(1)).and_hms_opt(0, 0, 0).unwrap_or_default().and_utc();

        let days = Query::select()
            .expr_as(
                Expr::from(Func::cust("generate_series").args([
                    Expr::val(from).cast_as("date"),
                    Expr::val(to).cast_as("date"),
                    Expr::val("1 day").cast_as("interval"),
                ]))
                .cast_as("date"),
                "date",
            )
            .to_owned();
        // `timezone('UTC', ts)` = `ts AT TIME ZONE 'UTC'`：取 UTC 日期
        let utc_date = Expr::from(Func::cust("timezone").args([Expr::val("UTC"), Expr::col(Ev::Ts)])).cast_as("date");
        let agg = Query::select()
            .expr_as(utc_date, "date")
            .expr_as(Self::count_all().filter(Self::is_clean()), "pageviews")
            .expr_as(Func::count_distinct(Expr::col(Ev::VisitorId)).filter(Self::is_clean()), "visitors")
            .expr_as(Self::count_all().filter(Expr::col(Ev::Verdict).ne(Self::CLEAN)), "excluded_pageviews")
            .from(Events)
            .cond_where(Self::in_window(site_id, start))
            .and_where(Expr::col(Ev::Ts).lt(end))
            .and_where(Self::is_pageview())
            // 按输出别名分组（`t_events` 没有叫 date 的列，PG 才会认成别名），见类型注释
            .add_group_by([Expr::col("date")])
            .to_owned();

        let query = Query::select()
            .expr_as(Expr::col(("days", "date")), "date")
            .expr_as(Self::zero_if_null(("agg", "pageviews")), "pageviews")
            .expr_as(Self::zero_if_null(("agg", "visitors")), "visitors")
            .expr_as(Self::zero_if_null(("agg", "excluded_pageviews")), "excluded_pageviews")
            .from("days")
            .left_join("agg", Expr::col(("days", "date")).equals(("agg", "date")))
            .order_by(("days", "date"), Order::Asc)
            .to_owned()
            .with(Self::ctes([("days", days), ("agg", agg)]));
        self.fetch_all(&query)
            .await
            .with_context(|| format!("daily series for {site_id}"))
    }

    pub async fn top_pages(&self, site_id: &str, since: DateTime<Utc>) -> anyhow::Result<Vec<PageRow>> {
        let query = Query::select()
            .columns([Ev::Hostname, Ev::Path])
            .expr_as(Self::count_all(), "pageviews")
            .expr_as(Func::count_distinct(Expr::col(Ev::VisitorId)), "visitors")
            .from(Events)
            .cond_where(Self::in_window(site_id, since))
            .and_where(Self::is_pageview())
            .and_where(Self::is_clean())
            .group_by_columns([Ev::Hostname, Ev::Path])
            .order_by("pageviews", Order::Desc)
            .order_by(Ev::Path, Order::Asc)
            .limit(Self::TOP_LIMIT)
            .to_owned();
        self.fetch_all(&query)
            .await
            .with_context(|| format!("top pages for {site_id}"))
    }

    /// 来源归类：utm_source 优先；否则取来源 URL 的主机（去掉 www.）；来源是本页主机（站内跳转）或缺失记为 `(direct)`。
    pub async fn top_sources(&self, site_id: &str, since: DateTime<Utc>) -> anyhow::Result<Vec<SourceRow>> {
        let ref_host = Func::lower(
            Func::cust("substring").args([Expr::col(Ev::Referrer), Expr::val(Self::REFERRER_HOST_PATTERN)]),
        );
        let src = Query::select()
            .columns([Ev::VisitorId, Ev::Hostname, Ev::UtmSource])
            .expr_as(ref_host, "ref_host")
            .from(Events)
            .cond_where(Self::in_window(site_id, since))
            .and_where(Self::is_pageview())
            .and_where(Self::is_clean())
            .to_owned();

        let source = Expr::case(Expr::col("utm_source").is_not_null(), Expr::col("utm_source"))
            .case(
                Expr::col("ref_host").is_null().or(Expr::col("ref_host").equals("hostname")),
                Expr::val("(direct)"),
            )
            .finally(Func::cust("regexp_replace").args([Expr::col("ref_host"), Expr::val("^www\\."), Expr::val("")]));
        let query = Query::select()
            .expr_as(source, "source")
            .expr_as(Self::count_all(), "pageviews")
            .expr_as(Func::count_distinct(Expr::col("visitor_id")), "visitors")
            .from("src")
            // `src` 里没有叫 source 的列，按输出别名分组
            .add_group_by([Expr::col("source")])
            .order_by("pageviews", Order::Desc)
            .order_by("source", Order::Asc)
            .limit(Self::TOP_LIMIT)
            .to_owned()
            .with(Self::ctes([("src", src)]));
        self.fetch_all(&query)
            .await
            .with_context(|| format!("top sources for {site_id}"))
    }

    /// 爬虫浏览量按 User-Agent 归并。名字在服务层用 `CrawlerCatalog` 认（名录是 Rust 代码，SQL 里没法复用）。
    ///
    /// 同一个爬虫会有很多 UA 变体（版本号、移动版），所以按 UA 分组的行数可能不少：只取前
    /// [`Self::CRAWLER_UA_LIMIT`] 个 UA，其余并成 `user_agent = NULL` 的一行，总数不丢。
    pub async fn crawler_user_agents(&self, site_id: &str, since: DateTime<Utc>) -> anyhow::Result<Vec<CrawlerUaRow>> {
        let ua = Query::select()
            .column(Ev::UserAgent)
            .expr_as(Self::count_all(), "pageviews")
            .from(Events)
            .cond_where(Self::in_window(site_id, since))
            .and_where(Self::is_pageview())
            .and_where(Expr::col(Ev::Verdict).eq(Self::CRAWLER))
            .group_by_col(Ev::UserAgent)
            .to_owned();
        let ranked = Query::select()
            .columns(["user_agent", "pageviews"])
            .expr_window_as(
                Func::cust("row_number"),
                WindowStatement::new()
                    .order_by("pageviews", Order::Desc)
                    .order_by("user_agent", Order::Asc)
                    .to_owned(),
                "rn",
            )
            .from("ua")
            .to_owned();
        // 名次之外的 UA 记成 NULL（CASE 没有 ELSE）
        let bucketed = Query::select()
            .expr_as(
                Expr::case(Expr::col("rn").lte(Self::CRAWLER_UA_LIMIT), Expr::col("user_agent")),
                "bucket",
            )
            .column("pageviews")
            .from("ranked")
            .to_owned();
        let query = Query::select()
            .expr_as(Expr::col("bucket"), "user_agent")
            .expr_as(Self::sum_bigint("pageviews"), "pageviews")
            .from("bucketed")
            .group_by_col("bucket")
            .to_owned()
            .with(Self::ctes([("ua", ua), ("ranked", ranked), ("bucketed", bucketed)]));
        self.fetch_all(&query)
            .await
            .with_context(|| format!("crawler user agents for {site_id}"))
    }

    /// 每个信号位在 bot / suspect 浏览量里的命中次数。`bits` 由服务层从 `BotFlags` 取，查询里不写死位值。
    /// 只返回至少命中一次的位。
    pub async fn signal_counts(
        &self,
        site_id: &str,
        since: DateTime<Utc>,
        bits: &[i64],
    ) -> anyhow::Result<Vec<SignalCountRow>> {
        // CROSS JOIN unnest(bits) AS "bit"：返回标量的表函数，唯一的列与表别名同名，即 "bit"."bit"
        let bit = || Expr::col(("bit", "bit"));
        let unnest = Func::cust("unnest").arg(Expr::val(bits.to_vec()).cast_as("int8[]"));
        let query = Query::select()
            .expr_as(bit(), "bit")
            .expr_as(Self::count_all().filter(Expr::col(Ev::Verdict).eq(Self::BOT)), "bot_pageviews")
            .expr_as(
                Self::count_all().filter(Expr::col(Ev::Verdict).eq(Self::SUSPECT)),
                "suspect_pageviews",
            )
            .from(Events)
            .cross_join(TableRef::FunctionCall(unnest, "bit".into_iden()))
            .cond_where(Self::in_window(site_id, since))
            .and_where(Self::is_pageview())
            .and_where(Self::is_bot_or_suspect())
            .and_where(Expr::col(Ev::BotFlags).bit_and(bit()).ne(0i64))
            .group_by_col(("bit", "bit"))
            .to_owned();
        self.fetch_all(&query)
            .await
            .with_context(|| format!("signal counts for {site_id}"))
    }

    /// bot / suspect 浏览量按 ASN 归并，前 [`Self::NETWORK_TOP`] 个单列，其余并成 `is_other` 的一行。
    /// 爬虫不算在内：Googlebot 从 Google 的网络来是正常的，算进来只会把真正的 bot 挤下去。
    pub async fn network_counts(&self, site_id: &str, since: DateTime<Utc>) -> anyhow::Result<Vec<NetworkCountRow>> {
        let agg = Query::select()
            .column(Ev::Asn)
            .expr_as(Func::max(Expr::col(Ev::AsOrganization)), "as_organization")
            .expr_as(Self::count_all().filter(Expr::col(Ev::Verdict).eq(Self::BOT)), "bot_pageviews")
            .expr_as(
                Self::count_all().filter(Expr::col(Ev::Verdict).eq(Self::SUSPECT)),
                "suspect_pageviews",
            )
            .from(Events)
            .cond_where(Self::in_window(site_id, since))
            .and_where(Self::is_pageview())
            .and_where(Self::is_bot_or_suspect())
            .group_by_col(Ev::Asn)
            .to_owned();
        let ranked = Query::select()
            .columns(["asn", "as_organization", "bot_pageviews", "suspect_pageviews"])
            .expr_window_as(
                Func::cust("row_number"),
                WindowStatement::new()
                    .order_by_expr(Expr::col("bot_pageviews").add(Expr::col("suspect_pageviews")), Order::Desc)
                    .order_by("asn", Order::Asc)
                    .to_owned(),
                "rn",
            )
            .from("agg")
            .to_owned();
        let in_top = || Expr::col("rn").lte(Self::NETWORK_TOP);
        let bucketed = Query::select()
            .expr_as(Expr::col("rn").gt(Self::NETWORK_TOP), "is_other")
            .expr_as(Expr::case(in_top(), Expr::col("asn")), "asn_top")
            .expr_as(Expr::case(in_top(), Expr::col("as_organization")), "org_top")
            .columns(["bot_pageviews", "suspect_pageviews"])
            .from("ranked")
            .to_owned();
        let query = Query::select()
            .column("is_other")
            .expr_as(Expr::col("asn_top"), "asn")
            .expr_as(Expr::col("org_top"), "as_organization")
            .expr_as(Self::sum_bigint("bot_pageviews"), "bot_pageviews")
            .expr_as(Self::sum_bigint("suspect_pageviews"), "suspect_pageviews")
            .from("bucketed")
            .group_by_columns(["is_other", "asn_top", "org_top"])
            .order_by("is_other", Order::Asc)
            .order_by_expr(
                Expr::from(Func::sum(Expr::col("bot_pageviews"))).add(Func::sum(Expr::col("suspect_pageviews"))),
                Order::Desc,
            )
            .to_owned()
            .with(Self::ctes([("agg", agg), ("ranked", ranked), ("bucketed", bucketed)]));
        self.fetch_all(&query)
            .await
            .with_context(|| format!("network counts for {site_id}"))
    }

    pub async fn quality(&self, site_id: &str, since: DateTime<Utc>) -> anyhow::Result<Vec<QualityRow>> {
        let query = Query::select()
            .column(Ev::Verdict)
            .expr_as(Self::count_all(), "pageviews")
            .from(Events)
            .cond_where(Self::in_window(site_id, since))
            .and_where(Self::is_pageview())
            .group_by_col(Ev::Verdict)
            .order_by("pageviews", Order::Desc)
            .to_owned();
        self.fetch_all(&query)
            .await
            .with_context(|| format!("quality for {site_id}"))
    }

    /// 执行构造好的查询，按列名映射成结果行。
    async fn fetch_all<T: FromQueryResult, S: StatementBuilder>(&self, query: &S) -> Result<Vec<T>, DbErr> {
        T::find_by_statement(self.db.get_database_backend().build(query))
            .all(&self.db)
            .await
    }

    /// 所有统计共用的范围：本站点、`ts >= since`、未软删除。
    fn in_window(site_id: &str, since: DateTime<Utc>) -> Condition {
        Condition::all()
            .add(Expr::col(Ev::SiteId).eq(site_id))
            .add(Expr::col(Ev::Ts).gte(since))
            .add(Events::alive())
    }

    fn is_pageview() -> Expr {
        Expr::col(Ev::Event).eq(Self::PAGEVIEW)
    }

    fn is_clean() -> Expr {
        Expr::col(Ev::Verdict).eq(Self::CLEAN)
    }

    fn is_bot_or_suspect() -> Expr {
        Expr::col(Ev::Verdict).is_in([Self::BOT, Self::SUSPECT])
    }

    /// 被排除的浏览量：pageview 且判定不是 clean。
    fn excluded_pageview() -> Condition {
        Condition::all()
            .add(Self::is_pageview())
            .add(Expr::col(Ev::Verdict).ne(Self::CLEAN))
    }

    /// `COUNT(*)`。
    fn count_all() -> FunctionCall {
        Func::count(Expr::col(Asterisk))
    }

    /// `COALESCE(col, 0)`：LEFT JOIN 补出来的空天记 0。
    fn zero_if_null(column: (&'static str, &'static str)) -> Expr {
        Func::coalesce([Expr::col(column), Expr::val(0i64)]).into()
    }

    /// `CAST(SUM(col) AS bigint)`：PG 的 sum(bigint) 返回 numeric，转回 i64 才能映射。
    fn sum_bigint(column: &'static str) -> Expr {
        Expr::from(Func::sum(Expr::col(column))).cast_as("bigint")
    }

    /// 按顺序拼 WITH 子句（后面的 CTE 可以引用前面的）。
    fn ctes<const N: usize>(parts: [(&'static str, SelectStatement); N]) -> WithClause {
        let mut clause = WithClause::new();
        for (name, query) in parts {
            clause.cte(CommonTableExpression::new().query(query).table_name(Alias::new(name)).to_owned());
        }
        clause
    }
}
