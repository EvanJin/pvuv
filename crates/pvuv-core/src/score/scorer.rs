use crate::classify::asn::AsnClassifier;
use crate::classify::crawler::CrawlerMatcher;
use crate::score::bot_flags::BotFlags;
use crate::score::outcome::{Score, ScoreStage, Verdict};
use crate::score::weights::ScoreWeights;
use crate::wire::edge_context::EdgeContext;
use crate::wire::ingest_event::IngestEvent;

/// 打分器：把客户端信号和边缘事实折算成分数与判定。
///
/// 目前只实现单条事件的实时初审（边缘 `/in` 调用）。会话复审与批量改判在源站实现，
/// 届时也在这里加方法，保证三审共用同一套位定义和权重。
#[derive(Debug, Clone, Default)]
pub struct Scorer {
    weights: ScoreWeights,
    asn: AsnClassifier,
    crawler: CrawlerMatcher,
}

impl Scorer {
    /// 满分。
    const MAX_SCORE: u8 = 100;

    pub fn new(weights: ScoreWeights) -> Self {
        Self {
            weights,
            ..Self::default()
        }
    }

    /// 单条事件的实时初审。
    pub fn score_realtime(&self, event: &IngestEvent, edge: &EdgeContext) -> Score {
        let flags = self.collect_flags(event, edge);

        // 自报身份的爬虫单独归类：它们不伪装，混进 bot 会让「恶意流量占比」失真。
        if self.crawler.matches(edge.user_agent.as_deref()) {
            return self.finish(flags, 0, Verdict::Crawler);
        }
        if flags.intersects(BotFlags::HARD) {
            return self.finish(flags, Self::MAX_SCORE, Verdict::Bot);
        }

        let score = self.weighted_score(flags, event.signals.interacted);
        let verdict = self.verdict_for(score);
        self.finish(flags, score, verdict)
    }

    /// 把各来源的信号收集成位图。
    fn collect_flags(&self, event: &IngestEvent, edge: &EdgeContext) -> BotFlags {
        let signals = &event.signals;
        let mut flags = BotFlags::empty();
        flags.set(BotFlags::WEBDRIVER, signals.webdriver);
        flags.set(BotFlags::AUTOMATION_GLOBALS, signals.automation_globals);
        flags.set(BotFlags::HONEYPOT, signals.honeypot);
        flags.set(BotFlags::DEVICE_MISMATCH, signals.device_mismatch);
        flags.set(BotFlags::SEC_FETCH_MISSING, !edge.sec_fetch_present);
        flags.set(BotFlags::DATACENTER_ASN, self.asn.is_datacenter(edge.asn));
        flags
    }

    /// 非硬信号按权重累加，有交互再给信任减分，结果夹在 0–100。
    fn weighted_score(&self, flags: BotFlags, interacted: bool) -> u8 {
        let w = &self.weights;
        let weighted = [
            (BotFlags::UA_CLIENT_HINTS_MISMATCH, w.ua_client_hints_mismatch),
            (BotFlags::DATACENTER_ASN, w.datacenter_asn),
            (BotFlags::SEC_FETCH_MISSING, w.sec_fetch_missing),
            (BotFlags::TIMEZONE_MISMATCH, w.timezone_mismatch),
            (BotFlags::DEVICE_MISMATCH, w.device_mismatch),
        ];
        let total: u32 = weighted
            .iter()
            .filter(|(flag, _)| flags.contains(*flag))
            .map(|(_, weight)| u32::from(*weight))
            .sum();
        let trust = if interacted { u32::from(w.interacted_trust) } else { 0 };
        let clamped = total.saturating_sub(trust).min(u32::from(Self::MAX_SCORE));
        // clamped 已被限制在 0–100，转换不会失败。
        u8::try_from(clamped).unwrap_or(Self::MAX_SCORE)
    }

    fn verdict_for(&self, score: u8) -> Verdict {
        if score >= self.weights.bot_from {
            return Verdict::Bot;
        }
        if score >= self.weights.suspect_from {
            return Verdict::Suspect;
        }
        Verdict::Clean
    }

    fn finish(&self, flags: BotFlags, bot_score: u8, verdict: Verdict) -> Score {
        Score {
            bot_score,
            verdict,
            bot_flags: flags,
            score_stage: ScoreStage::Realtime,
        }
    }
}
