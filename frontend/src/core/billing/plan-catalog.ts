import { NumberFormat } from '@/core/format/number-format';

/** 套餐 id：与后端（Phase 3 的 t_plan）同名，线上字段用它。 */
export type PlanId = 'free' | 'starter' | 'growth' | 'business';

/** 计费周期：按月或按年。 */
export type BillingPeriod = 'month' | 'year';

/** 一档套餐的事实。 */
export interface Plan {
  readonly id: PlanId;
  readonly name: string;
  /** 月付价，美元整数；免费档 0。 */
  readonly monthUsd: number;
  /** 年付价，美元整数 = 10 × 月付（「两个月免费」）。 */
  readonly yearUsd: number;
  /** 每月包含的真人（clean）pageview。 */
  readonly pageviews: number;
  /** 最多几个站点。 */
  readonly sites: number;
}

/**
 * 订阅套餐目录（2026-12-03 产品负责人「档位价格可以」，设计稿 Flow v2 的 MainV2 `CATALOG` / 07 Pricing）。
 *
 * 前端只有这一份：首页价格栏、定价页、安装指南结尾、条款「Plans and usage」都从这里取数，改价只改这里
 * （后端 Phase 3 有自己的套餐表；两边的数字必须一致，改价时一起改）。
 *
 * 规则（同一天定的，写在定价页与条款里）：只算 clean pageview，按 UTC 自然月、跨该账号全部站点累计；80% / 100% 发邮件；
 * 超过 200%（{@link CAP_MULTIPLE}）暂停采集到下月 1 日；连续两个月超额请用户升级；所有档位功能一样，只差量与站点数。
 */
export class PlanCatalog {
  static readonly PLANS: readonly Plan[] = [
    { id: 'free', name: 'Free', monthUsd: 0, yearUsd: 0, pageviews: 10_000, sites: 2 },
    { id: 'starter', name: 'Starter', monthUsd: 9, yearUsd: 90, pageviews: 100_000, sites: 10 },
    { id: 'growth', name: 'Growth', monthUsd: 19, yearUsd: 190, pageviews: 500_000, sites: 30 },
    { id: 'business', name: 'Business', monthUsd: 49, yearUsd: 490, pageviews: 2_000_000, sites: 100 },
  ];

  /** 到套餐量的几倍暂停采集（2026-12-03 产品负责人「设置上限」，2× 随设计稿一起确认）。 */
  static readonly CAP_MULTIPLE = 2;

  /** 免费档。 */
  static free(): Plan {
    return PlanCatalog.PLANS[0];
  }

  /** 最便宜的付费档（「from $9」）。 */
  static cheapestPaid(): Plan {
    return PlanCatalog.PLANS[1];
  }

  /** 最高档（更大的量走邮件定制）。 */
  static top(): Plan {
    return PlanCatalog.PLANS[PlanCatalog.PLANS.length - 1];
  }

  /** `10,000` 这类千分位写法。 */
  static pageviewsText(plan: Plan): string {
    return NumberFormat.int(plan.pageviews);
  }

  /**
   * 价签：大字、后缀、下面一行小字（设计稿 07 的卡片）。
   * 月付「$9 / month」+「$90 if paid yearly」；年付「$90 / year」+「$7.50 a month, billed yearly」；免费「$0 forever」+「No card needed」。
   * @param plan 套餐
   * @param period 当前看的计费周期
   */
  static priceTag(plan: Plan, period: BillingPeriod): { price: string; per: string; note: string } {
    if (plan.monthUsd === 0) return { price: '$0', per: 'forever', note: 'No card needed' };
    if (period === 'year') {
      return { price: `$${plan.yearUsd}`, per: '/ year', note: `$${(plan.yearUsd / 12).toFixed(2)} a month, billed yearly` };
    }
    return { price: `$${plan.monthUsd}`, per: '/ month', note: `$${plan.yearUsd} if paid yearly` };
  }
}
