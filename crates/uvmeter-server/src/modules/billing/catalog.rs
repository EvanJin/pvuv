use serde::Serialize;

/// 套餐档位（线上写法与前端 `PlanId` 一致）。声明顺序就是档位高低（`PlanChangePolicy` 用它判升降级）。
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum PlanCode {
    Free,
    Starter,
    Growth,
    Business,
}

/// 计费周期（线上写法与前端 `BillingPeriod` 一致）。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum BillingInterval {
    Month,
    Year,
}

/// 一档套餐的事实。
#[derive(Debug, Clone, Copy)]
pub struct Plan {
    pub code: PlanCode,
    pub name: &'static str,
    /// 月付价，美元整数；免费档 0。
    pub month_usd: u32,
    /// 每月包含的真人（clean）pageview。
    pub pageviews: u64,
    pub sites: u32,
}

/// 一个可买的价格 = 套餐 × 周期，对应 Waffo 上的一个订阅商品。
#[derive(Debug, Clone, Copy)]
pub struct Price {
    /// `starter_month` 这类价格代码：写在 Waffo 商品的 metadata（`price_code`）里，回调按它认商品；
    /// 也是 `t_prices` 的键与接口上的值。**上线后不能改**（已开的订阅、账单都记着它）。
    pub code: &'static str,
    pub plan: PlanCode,
    pub interval: BillingInterval,
}

/// 订阅套餐目录（2026-12-03 产品负责人「档位价格可以」）：Free 1 万 · Starter $9 10 万 · Growth $19 50 万 ·
/// Business $49 200 万，站点 2 / 10 / 30 / 100，年付 = 10 个月。
///
/// **与前端 `frontend/src/core/billing/plan-catalog.ts` 是同一组数字**，改价要两边一起改，还要同步条款与定价页文案，
/// 并跑 `uvmeter waffo-catalog --apply` 改 Waffo 商品（渠道会生成新版本，已有订阅留在原价）。
/// meme 把目录放在 `t_plan` / `t_price` 表里；本仓只有四档、改价必然连带前端与条款一起发版，放代码里两边更不容易对不上。
pub struct PlanCatalog;

impl PlanCatalog {
    const PLANS: [Plan; 4] = [
        Plan {
            code: PlanCode::Free,
            name: "Free",
            month_usd: 0,
            pageviews: 10_000,
            sites: 2,
        },
        Plan {
            code: PlanCode::Starter,
            name: "Starter",
            month_usd: 9,
            pageviews: 100_000,
            sites: 10,
        },
        Plan {
            code: PlanCode::Growth,
            name: "Growth",
            month_usd: 19,
            pageviews: 500_000,
            sites: 30,
        },
        Plan {
            code: PlanCode::Business,
            name: "Business",
            month_usd: 49,
            pageviews: 2_000_000,
            sites: 100,
        },
    ];

    /// 付费价格（免费档没有商品）。顺序 = 价格页从左到右、先月后年。
    pub const PRICES: [Price; 6] = [
        Price {
            code: "starter_month",
            plan: PlanCode::Starter,
            interval: BillingInterval::Month,
        },
        Price {
            code: "starter_year",
            plan: PlanCode::Starter,
            interval: BillingInterval::Year,
        },
        Price {
            code: "growth_month",
            plan: PlanCode::Growth,
            interval: BillingInterval::Month,
        },
        Price {
            code: "growth_year",
            plan: PlanCode::Growth,
            interval: BillingInterval::Year,
        },
        Price {
            code: "business_month",
            plan: PlanCode::Business,
            interval: BillingInterval::Month,
        },
        Price {
            code: "business_year",
            plan: PlanCode::Business,
            interval: BillingInterval::Year,
        },
    ];

    /// 年付 = 几个月的价（「两个月免费」）。
    const MONTHS_PER_PAID_YEAR: u32 = 10;

    pub fn plan(code: PlanCode) -> Plan {
        Self::PLANS[code as usize]
    }

    pub fn free() -> Plan {
        Self::plan(PlanCode::Free)
    }

    /// 按价格代码找价格；不认识的为 `None`。
    pub fn price(code: &str) -> Option<Price> {
        Self::PRICES.iter().copied().find(|price| price.code == code)
    }
}

impl Price {
    /// 标价，美元整数（税另算，Waffo 结账时按买家所在地加）。
    pub fn amount_usd(&self) -> u32 {
        let month = PlanCatalog::plan(self.plan).month_usd;
        match self.interval {
            BillingInterval::Month => month,
            BillingInterval::Year => month * PlanCatalog::MONTHS_PER_PAID_YEAR,
        }
    }

    /// Waffo 价格对象要的金额字符串（`"9.00"`）。
    pub fn amount_text(&self) -> String {
        format!("{}.00", self.amount_usd())
    }

    pub fn plan(&self) -> Plan {
        PlanCatalog::plan(self.plan)
    }
}
