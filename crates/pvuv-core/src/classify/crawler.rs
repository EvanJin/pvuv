/// 识别自报身份的爬虫 User-Agent。
///
/// 只做小写子串匹配，刻意不用正则：将来会支持导入外部爬虫目录，不可信的正则可能在
/// 每条事件上触发灾难性回溯（参考实现 §6.6 的同一约束）。
#[derive(Debug, Clone)]
pub struct CrawlerMatcher {
    needles: &'static [&'static str],
}

impl CrawlerMatcher {
    /// 内置关键词，均为小写。`bot`/`spider`/`crawl` 覆盖绝大多数规范命名的爬虫。
    ///
    /// `HeadlessChrome`、`python-requests`、`curl` 这类脚本 UA 刻意不放在这里：它们不是
    /// 「自报身份的爬虫」而是脚本流量，应当计入 bot，后续作为单独的服务端信号实现。
    const BUILTIN_NEEDLES: &'static [&'static str] = &[
        "bot", "spider", "crawl", "slurp", "facebookexternalhit", "mediapartners-google",
    ];

    /// UA 缺失不算爬虫：缺 UA 交给其他信号判断，避免把隐私浏览器误归类。
    pub fn matches(&self, user_agent: Option<&str>) -> bool {
        let Some(user_agent) = user_agent else {
            return false;
        };
        let lowered = user_agent.to_ascii_lowercase();
        self.needles.iter().any(|needle| lowered.contains(needle))
    }
}

impl Default for CrawlerMatcher {
    fn default() -> Self {
        Self {
            needles: Self::BUILTIN_NEEDLES,
        }
    }
}
