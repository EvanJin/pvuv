use std::collections::HashMap;

use uvmeter_core::classify::asn::AsnClassifier;
use uvmeter_core::classify::crawler_catalog::CrawlerCatalog;
use uvmeter_core::score::bot_flags::BotFlags;

use crate::modules::stats::domain::{CrawlerRow, CrawlerUaRow, NetworkCountRow, NetworkRow, SignalCountRow, SignalRow};

/// 把仓储层的原始计数整理成看板「为什么不算人」三栏要的行（设计稿 04 · Traffic quality，2026-12-03）。
///
/// 只做纯整理（认名字、合并、排序、补标记），不碰数据库；分类用的名单都取自 `uvmeter-core`，
/// 与边缘打分器同一份，看板上标的「DATA CENTER」「ALWAYS BOT」才和实际判定对得上。
#[derive(Debug, Clone, Default)]
pub struct BreakdownAssembler {
    catalog: CrawlerCatalog,
    asn: AsnClassifier,
}

impl BreakdownAssembler {
    /// 「Crawlers by name」单列的名字数（与设计稿一致：5 个 + 其他）。
    const CRAWLER_TOP: usize = 5;

    /// 需要统计的信号位，交给 SQL 的 `unnest`（`bot_flags` 列是 BIGINT）。
    pub fn signal_bits(&self) -> Vec<i64> {
        BotFlags::all().iter().map(|flag| i64::from(flag.bits())).collect()
    }

    /// UA → 名字，同名合并；前 [`Self::CRAWLER_TOP`] 个单列，名录里没有的、名次之外的、
    /// 仓储层已归并的长尾都并进最后一行「其他」（`name = None`），没有就不出这一行。
    pub fn crawlers(&self, rows: Vec<CrawlerUaRow>) -> Vec<CrawlerRow> {
        let mut named: HashMap<&'static str, (&'static str, i64)> = HashMap::new();
        let mut other = 0_i64;
        for row in rows {
            let Some(crawler) = self.catalog.identify(row.user_agent.as_deref()) else {
                other += row.pageviews;
                continue;
            };
            named.entry(crawler.name).or_insert((crawler.operator, 0)).1 += row.pageviews;
        }

        let mut ranked: Vec<_> = named.into_iter().collect();
        // 同票按名字排，结果稳定（HashMap 的遍历顺序不固定）
        ranked.sort_by(|a, b| b.1.1.cmp(&a.1.1).then(a.0.cmp(b.0)));
        other += ranked.iter().skip(Self::CRAWLER_TOP).map(|(_, (_, views))| views).sum::<i64>();

        let mut out: Vec<CrawlerRow> = ranked
            .into_iter()
            .take(Self::CRAWLER_TOP)
            .map(|(name, (operator, pageviews))| CrawlerRow {
                name: Some(name.to_owned()),
                operator: Some(operator.to_owned()),
                pageviews,
            })
            .collect();
        if other > 0 {
            out.push(CrawlerRow { name: None, operator: None, pageviews: other });
        }
        out
    }

    /// 位 → 信号键（`BotFlags` 位名的小写）与是否硬信号，按命中总数降序。
    /// 不认识的位（较新的边缘写入、本版本还没有的）SQL 不会查，自然不出现。
    pub fn signals(&self, rows: Vec<SignalCountRow>) -> Vec<SignalRow> {
        let names: HashMap<i64, (String, bool)> = BotFlags::all()
            .iter_names()
            .map(|(name, flag)| (i64::from(flag.bits()), (name.to_ascii_lowercase(), BotFlags::HARD.contains(flag))))
            .collect();
        let mut out: Vec<SignalRow> = rows
            .into_iter()
            .filter_map(|row| {
                let (signal, hard) = names.get(&row.bit)?.clone();
                Some(SignalRow {
                    signal,
                    hard,
                    bot_pageviews: row.bot_pageviews,
                    suspect_pageviews: row.suspect_pageviews,
                })
            })
            .collect();
        out.sort_by(|a, b| {
            (b.bot_pageviews + b.suspect_pageviews)
                .cmp(&(a.bot_pageviews + a.suspect_pageviews))
                .then(a.signal.cmp(&b.signal))
        });
        out
    }

    /// 补上「是否数据中心」；顺序沿用仓储层（单列的按量降序，「其他」在最后）。
    pub fn networks(&self, rows: Vec<NetworkCountRow>) -> Vec<NetworkRow> {
        rows.into_iter()
            .map(|row| NetworkRow {
                datacenter: !row.is_other && self.asn.is_datacenter(row.asn.and_then(|asn| u32::try_from(asn).ok())),
                is_other: row.is_other,
                asn: row.asn,
                as_organization: row.as_organization,
                bot_pageviews: row.bot_pageviews,
                suspect_pageviews: row.suspect_pageviews,
            })
            .collect()
    }
}
