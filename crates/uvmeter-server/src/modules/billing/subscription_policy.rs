/// 订阅在时间上的几条规则（照 meme / prow 的 `SubscriptionPolicy`）：什么时候还给套餐、什么时候还算占着坑。
///
/// 集中在这里，是因为同一组判据要在几处保持一致：套餐解析（`SubscriptionService::plan_of`）、结账前的「已订阅」判断、
/// 取消 / 恢复、回调里的收尾。各写一份的下场是界面说「生效中」，套餐却已经掉回免费档。
pub struct SubscriptionPolicy;

impl SubscriptionPolicy {
    /// 本期结束后仍给套餐的宽限：48 小时。Waffo 的周期只到日期，续费回调要到续费日当天晚些时候才到；
    /// 没有宽限期，续费日当天付费用户会先掉回免费档、等回调到了再升回来（prow 实测）。
    pub const GRACE_MS: i64 = 48 * 60 * 60 * 1000;

    /// 订阅本期结束后多久仍算「占着坑」（不许再新签、仍可在线取消）：30 天。欠费时渠道认为本期已结束，但还在催缴、
    /// 随时可能补扣成功，这段时间放行新签就是两份订阅叠加扣费；再久仍没有终止事件多半是回调丢了，不能永远挡住这个用户。
    pub const GATEWAY_STALE_MS: i64 = 30 * 24 * 60 * 60 * 1000;

    /// 回调找不到对应订阅时，多久之后不再等「开通」事件、转人工：1 小时。刚发生的多半是乱序，回 500 等 Waffo 重投；
    /// 一小时前的还找不到，就不是乱序了。
    pub const ORPHAN_EVENT_MS: i64 = 60 * 60 * 1000;

    /// 本期结束晚于这个时刻的订阅仍给套餐。
    pub fn access_cutoff(now_ms: i64) -> i64 {
        now_ms - Self::GRACE_MS
    }

    /// 本期结束晚于这个时刻的未终止订阅仍占着坑。
    pub fn stale_cutoff(now_ms: i64) -> i64 {
        now_ms - Self::GATEWAY_STALE_MS
    }
}
