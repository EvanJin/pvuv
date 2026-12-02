use url::Url;

/// 从页面 URL 解析出的落库维度：主机、路径、UTM、广告点击 ID。
///
/// 解析放在源站消费阶段而不是客户端：客户端只报完整 URL，规则变化时不需要等 SDK 缓存过期。
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct PageUrl {
    pub hostname: String,
    pub path: String,
    pub utm_source: Option<String>,
    pub utm_medium: Option<String>,
    pub utm_campaign: Option<String>,
    pub utm_term: Option<String>,
    pub utm_content: Option<String>,
    /// 命中的广告点击参数名，例如 `gclid`。
    pub click_id_type: Option<String>,
    pub click_id: Option<String>,
}

impl PageUrl {
    /// 识别的点击 ID 参数，按优先级排列：同时出现多个时取第一个。
    const CLICK_ID_PARAMS: &'static [&'static str] = &["gclid", "fbclid", "ttclid", "msclkid", "ref"];

    /// 解析失败（非法 URL）返回 `None`，由调用方决定丢弃还是降级。
    pub fn parse(raw: &str) -> Option<Self> {
        let url = Url::parse(raw).ok()?;
        let hostname = url.host_str()?.to_ascii_lowercase();
        let mut page = Self {
            hostname,
            path: url.path().to_owned(),
            ..Self::default()
        };
        for (key, value) in url.query_pairs() {
            page.absorb_param(&key, value.into_owned());
        }
        Some(page)
    }

    /// 把一个查询参数归入对应维度；空值不记录。
    fn absorb_param(&mut self, key: &str, value: String) {
        if value.is_empty() {
            return;
        }
        let slot = match key {
            "utm_source" => &mut self.utm_source,
            "utm_medium" => &mut self.utm_medium,
            "utm_campaign" => &mut self.utm_campaign,
            "utm_term" => &mut self.utm_term,
            "utm_content" => &mut self.utm_content,
            _ => return self.absorb_click_id(key, value),
        };
        slot.get_or_insert(value);
    }

    fn absorb_click_id(&mut self, key: &str, value: String) {
        if self.click_id.is_some() || !Self::CLICK_ID_PARAMS.contains(&key) {
            return;
        }
        self.click_id_type = Some(key.to_owned());
        self.click_id = Some(value);
    }
}
