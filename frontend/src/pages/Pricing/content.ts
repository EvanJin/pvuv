import { PlanCatalog } from '@/core/billing/plan-catalog';
import { SiteConfig } from '@/core/site/config';
import type { FaqItem } from '@/core/site/structured-data';

/**
 * 定价页的文案数据（设计稿 07 Pricing）。计费问答**只在这里**（首页 FAQ 一条都没有），同时画在页面上、写进 FAQPage。
 * 每条规则都是 2026-12-03 产品负责人定的：只算 clean · 80% / 100% 发邮件 · 200% 暂停到下月 1 日、升级 1 分钟内恢复 ·
 * 连续两个月超额请升级 · 扣款失败邮件 + Waffo 重试、仍失败回免费档 · 取消与降级当期结束生效。
 */
export class PricingContent {
  /** 「Every plan includes」：所有档位功能一样，只差量与站点数（按功能分档就得藏起机器人数据，那是产品的核心）。 */
  static readonly INCLUDES: ReadonlyArray<{ text: string; soon?: boolean }> = [
    { text: 'A verdict on every pageview: clean, suspect, bot or crawler' },
    { text: 'Crawlers by name, why visits were flagged, and the networks they came from' },
    { text: 'Visitors, pageviews, sources, UTM tags and ad click IDs, time on page' },
    { text: 'Custom events and signed-in users recorded' },
    { text: 'IP addresses hashed at the edge, never stored; raw visits kept 24 months' },
    { text: 'Ad guard for AdSense', soon: true },
  ];

  /** 「How usage is counted」。 */
  static readonly COUNTING: readonly string[] = [
    'Only pageviews judged clean count, across all your sites, per calendar month (UTC).',
    'We email you at 80% and at 100% of your plan.',
    `Going over keeps recording up to twice your plan. At ${PlanCatalog.CAP_MULTIPLE * 100}%, collection pauses until the 1st of next month, or until you upgrade.`,
    'If you’re over two months in a row, we’ll ask you to move to a plan that fits.',
    'Upgrades start at once. Downgrades and cancellations take effect when the period you paid for ends.',
  ];

  /**
   * 免费内测（设计稿 07d / 07e，2026-12-04 产品负责人「确认，不限量，不写邮件通知」）：横幅正文与问答第一条共用这组事实——
   * 全部功能、不要卡、不结账、不限 pageview 与站点数；内测结束后照本页的套餐。只在 `AuthStore.freeBeta` 为真时出现。
   */
  static readonly BETA_BODY = 'Every feature, with no card, no checkout and no pageview or site limits. The plans below are what we’ll charge once the beta ends.';

  /**
   * 内测时排在问答最前的一条。**不进 FAQPage 结构化数据**：内测状态是浏览器里从 `/auth/me` 拿到后才知道的，
   * 预渲染与实时 SSR 的 HTML 里没有它，结构化数据只能与预渲染出来的问答一致。
   */
  static readonly BETA_FAQ: FaqItem = {
    question: `Is ${SiteConfig.NAME} free right now?`,
    answer: `Yes. While ${SiteConfig.NAME} is in beta, every account gets every feature at no charge, with no card, no checkout and no pageview or site limits. When the beta ends, the plans on this page apply.`,
  };

  static readonly FAQ: readonly FaqItem[] = [
    {
      question: 'What counts as a pageview?',
      answer:
        'Each page a person opens on one of your sites, including address changes in single-page apps. Only pageviews judged clean count toward your plan. Custom events and time-on-page reports are free.',
    },
    {
      question: 'Do bots count toward my plan?',
      answer: 'No. Visits judged suspect, bot or crawler are shown on your dashboard but never billed, so a bot attack doesn’t raise your bill.',
    },
    {
      question: 'What happens if I go over my plan?',
      answer: `We email you at 80% and 100% and keep recording, with no extra charge. At ${PlanCatalog.CAP_MULTIPLE * 100}% of your plan we pause collection until the 1st of next month and email you again; upgrading restarts it within a minute. If you’re over two months in a row, we’ll ask you to move to a plan that fits.`,
    },
    {
      question: 'What if a payment fails?',
      answer:
        'We email you, and Waffo Pancake tries the charge again over the next few days. If none of the tries goes through, your account moves to Free. Your sites and data stay.',
    },
    {
      question: 'Can I cancel anytime?',
      answer:
        'Yes, from Plan & usage in your account. Your plan stays active until the end of the period you paid for, then your account moves to Free. Your data stays.',
    },
    {
      question: 'Who handles payment?',
      answer:
        'Waffo Pancake is the merchant of record: it runs checkout, charges your card and handles sales tax and VAT. Prices are in US dollars.',
    },
    {
      question: 'Do you offer refunds?',
      answer: `Payments are final, except duplicate charges, charges after a cancellation took effect, and where consumer law in your country requires one. Email ${SiteConfig.SUPPORT_EMAIL} before disputing a charge with your bank.`,
    },
  ];
}
