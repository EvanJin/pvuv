use crate::modules::billing::catalog::{BillingInterval, Price};
use crate::modules::billing::domain::{ChangeTiming, PlanChangeBlock};

/// 换方案**什么时候生效**（照 meme 的 `PlanChangePolicy`；Waffo 的 `changeTiming` 由我们显式传，不让渠道推导 —— 推导结果渠道不回显）。
///
/// 按档位，不按价格：
/// - 换到更高的档 → 立即生效（新周期从今天开始，Waffo 按天折抵旧方案没用完的钱）；
/// - 更低的档、或同档年付 → 月付 → 下个周期生效（本期付过的照常用完）；
/// - 同档月付 → 年付 → 立即生效（多付了钱，不该让人等一个月）。
///
/// Waffo 的两条硬约束（`create-checkout-session` 文档「新方案何时生效」）：
/// 1. 立即生效要求离下次扣款 ≥ 24 小时，升级在最后 24 小时内不会自动降到下周期、直接 400 —— 所以最后 24 小时改成下周期；
/// 2. 渠道按税前价格判方向：降级或同价要立即生效必须另传金额（不覆盖 Waffo 的折抵），所以「档位更高但更便宜」
///    （Growth 年付 $190 → Business 月付 $49）也只能下周期生效。
///
/// 下周期生效要求离本期结束 ≥ 1 小时，不够时两种都不收 —— 回 `PeriodEnding`，等新周期开始再换。
pub struct PlanChangePolicy;

impl PlanChangePolicy {
    /// 立即生效的最小提前量：离下次扣款 ≥ 24 小时。
    const IMMEDIATE_MIN_LEAD_MS: i64 = 24 * 60 * 60 * 1000;
    /// 下周期生效的最小提前量：离本期结束 ≥ 1 小时。
    const NEXT_PERIOD_MIN_LEAD_MS: i64 = 60 * 60 * 1000;

    /// `period_end_ms` 是本期结束（也是下次扣款）的时刻。
    pub fn timing(current: Price, target: Price, period_end_ms: i64, now_ms: i64) -> Result<ChangeTiming, PlanChangeBlock> {
        let lead = period_end_ms - now_ms;
        if lead < Self::NEXT_PERIOD_MIN_LEAD_MS {
            return Err(PlanChangeBlock::PeriodEnding);
        }
        if !Self::wants_immediate(current, target) {
            return Ok(ChangeTiming::NextPeriod);
        }
        if target.amount_usd() <= current.amount_usd() {
            return Ok(ChangeTiming::NextPeriod);
        }
        if lead < Self::IMMEDIATE_MIN_LEAD_MS {
            return Ok(ChangeTiming::NextPeriod);
        }
        Ok(ChangeTiming::Immediate)
    }

    /// 按档位与周期，产品上是否希望立即生效（渠道约束另算）。
    fn wants_immediate(current: Price, target: Price) -> bool {
        if target.plan != current.plan {
            return target.plan > current.plan;
        }
        current.interval == BillingInterval::Month && target.interval == BillingInterval::Year
    }
}
