/// 一个叫得出名字的爬虫：展示名与运营方。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct KnownCrawler {
    /// 爬虫自报的名字（按它官方文档的大小写），例如 `Googlebot`。
    pub name: &'static str,
    /// 谁在跑它，例如 `Google Search`。
    pub operator: &'static str,
}

/// 爬虫名录：把已判为 crawler 的 User-Agent 归到一个具体的名字上，供看板「Crawlers by name」展示。
///
/// 与 [`crate::classify::crawler::CrawlerMatcher`] 分开：那边决定「算不算爬虫」（影响判定与计数，改它要谨慎），
/// 这里只决定「叫什么名字」（纯展示，名单随时可以加）。两者变化的原因不同，所以不合并；
/// 名录里认不出的爬虫照样是 crawler，只是在看板上归入「其他爬虫」。
///
/// 与 `CrawlerMatcher` 同一约束：只做小写子串匹配，不用正则。
#[derive(Debug, Clone)]
pub struct CrawlerCatalog {
    entries: &'static [(&'static str, KnownCrawler)],
}

impl CrawlerCatalog {
    /// 内置名录：(小写子串, 名字)。**按顺序取第一个命中**，所以更具体的写在前面
    /// （例如 `adsbot-google` 要在任何以 `google` 结尾的条目之前）。
    /// 名字只收各家公开文档里写明的 UA 标记；不在这里的照样计为 crawler。
    const BUILTIN: &'static [(&'static str, KnownCrawler)] = &[
        // 搜索引擎
        ("adsbot-google", KnownCrawler { name: "AdsBot-Google", operator: "Google Ads" }),
        ("mediapartners-google", KnownCrawler { name: "Mediapartners-Google", operator: "Google AdSense" }),
        ("googlebot", KnownCrawler { name: "Googlebot", operator: "Google Search" }),
        ("bingbot", KnownCrawler { name: "Bingbot", operator: "Microsoft Bing" }),
        ("yandexbot", KnownCrawler { name: "YandexBot", operator: "Yandex" }),
        ("baiduspider", KnownCrawler { name: "Baiduspider", operator: "Baidu" }),
        ("duckduckbot", KnownCrawler { name: "DuckDuckBot", operator: "DuckDuckGo" }),
        ("applebot", KnownCrawler { name: "Applebot", operator: "Apple" }),
        ("petalbot", KnownCrawler { name: "PetalBot", operator: "Huawei Petal Search" }),
        ("slurp", KnownCrawler { name: "Slurp", operator: "Yahoo" }),
        // AI
        ("oai-searchbot", KnownCrawler { name: "OAI-SearchBot", operator: "OpenAI" }),
        ("gptbot", KnownCrawler { name: "GPTBot", operator: "OpenAI" }),
        ("claudebot", KnownCrawler { name: "ClaudeBot", operator: "Anthropic" }),
        ("perplexitybot", KnownCrawler { name: "PerplexityBot", operator: "Perplexity" }),
        ("bytespider", KnownCrawler { name: "Bytespider", operator: "ByteDance" }),
        ("amazonbot", KnownCrawler { name: "Amazonbot", operator: "Amazon" }),
        ("ccbot", KnownCrawler { name: "CCBot", operator: "Common Crawl" }),
        // SEO 工具
        ("ahrefsbot", KnownCrawler { name: "AhrefsBot", operator: "Ahrefs" }),
        ("semrushbot", KnownCrawler { name: "SemrushBot", operator: "Semrush" }),
        ("mj12bot", KnownCrawler { name: "MJ12bot", operator: "Majestic" }),
        ("dotbot", KnownCrawler { name: "DotBot", operator: "Moz" }),
        // 社交 / 聊天的链接预览
        ("facebookexternalhit", KnownCrawler { name: "facebookexternalhit", operator: "Meta link previews" }),
        ("twitterbot", KnownCrawler { name: "Twitterbot", operator: "X link previews" }),
        ("linkedinbot", KnownCrawler { name: "LinkedInBot", operator: "LinkedIn link previews" }),
        ("slackbot", KnownCrawler { name: "Slackbot", operator: "Slack link previews" }),
        ("discordbot", KnownCrawler { name: "Discordbot", operator: "Discord link previews" }),
        ("telegrambot", KnownCrawler { name: "TelegramBot", operator: "Telegram link previews" }),
    ];

    /// 认出 UA 是哪个爬虫；认不出（或没有 UA）返回 `None`。
    pub fn identify(&self, user_agent: Option<&str>) -> Option<KnownCrawler> {
        let lowered = user_agent?.to_ascii_lowercase();
        self.entries
            .iter()
            .find(|(needle, _)| lowered.contains(needle))
            .map(|(_, crawler)| *crawler)
    }
}

impl Default for CrawlerCatalog {
    fn default() -> Self {
        Self {
            entries: Self::BUILTIN,
        }
    }
}
