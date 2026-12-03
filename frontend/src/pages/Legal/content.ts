import { PlanCatalog } from '@/core/billing/plan-catalog';
import { SiteConfig } from '@/core/site/config';

/** 法律文件：条款或隐私政策。 */
export type LegalDoc = 'terms' | 'privacy';

/** 文件里的一节：锚点 id、标题、若干段纯文本。 */
export interface LegalSection {
  readonly id: string;
  readonly title: string;
  readonly paragraphs: readonly string[];
}

/** 一份法律文件。 */
export interface LegalDocument {
  readonly path: '/terms' | '/privacy';
  readonly title: string;
  /** 第一段，兼作 meta description（≤ 160）：一句话说清这份文件管什么。 */
  readonly intro: string;
  readonly sections: readonly LegalSection[];
}

/**
 * 服务条款与隐私政策的正文（设计稿 08 / 09 LegalScreen，Flow v2 2026-12-03；产品负责人「参考 memeremix 的 terms 和 privacy，补齐该站点」，
 * 主体名「Uvmeter」、联系地址 support@uvmeter.ai）。
 *
 * 照 Meme Remix 的：白话分节、「Uvmeter（we, us）」、美元经 Waffo Pancake（merchant of record）、除列明情形外款项不退、
 * 拒付前先发邮件、责任上限 = 三个月费用与 50 美元取大、30 天内申诉、适用 Uvmeter 主要经营地法律。
 * 不照抄的：Meme Remix 是面向消费者的 AI 视频应用，Uvmeter 是给网站主用的统计服务 —— 所以没有 AI 模型、照片、审核几节；年龄 18+；
 * 新加两块产品需要的：条款「Your visitors」（站长负责告知访客、在法律要求时取得同意，我们代站长处理访客数据，不得传个人信息）；
 * 隐私政策分两类人（客户：我们决定；访客：我们代站长处理）。
 *
 * 事实取自 2026-12-03 的代码：t_users 存 Google sub、邮箱、名字、头像地址、最后登录；登录 cookie `uvmeter_session` 最长 30 天、
 * 令牌只存哈希；insight.js 存 `_hm_vid`（cookie + localStorage，13 个月）、`_hm_ses`、`_hm_uid`（localStorage）；边缘只留 IP 与
 * /24（IPv4）或 /48（IPv6）段的 HMAC-SHA256，不存 IP；地理、ASN、机房、协议、TLS、UA 来自 Cloudflare；五个是 / 否浏览器信号。
 * 套餐数字取 `PlanCatalog`。
 *
 * ⚠ **这里写到、但截至 2026-12-03 还没做的**（这两页必须与它们同版上线，`uvmeter-release` 发版核对时逐条确认）：
 * 1. 按月删除超过 24 个月的事件分区（现在没有清理任务）；
 * 2. 经 Resend 发账号邮件：用量 80% / 100% / 200%、扣款失败、回到免费档；
 * 3. 200% 上限：边缘停采该账号全部站点到下月 1 日，升级后 1 分钟内恢复；
 * 4. 扣款失败：Waffo 重试 / 过期的 webhook 把账号转回免费档；
 * 5. 注销：30 天内删除账号，以及按请求提前删除某个站点的访问数据；
 * 6. 计费本身（套餐、Waffo 结账与 webhook、用量计数）。
 */
export class LegalContent {
  /** 两份文件的最后更新日期（页面上的「Last updated」与 sitemap 的 lastmod）。改正文时一起改。 */
  static readonly UPDATED = '2026-12-03';

  static readonly TERMS: LegalDocument = {
    path: '/terms',
    title: 'Terms of Service',
    intro: `The rules for using ${SiteConfig.NAME}: plans and billing, your websites and their visitors, acceptable use, and what happens if something goes wrong.`,
    sections: [
      {
        id: 'who',
        title: 'Who we are',
        paragraphs: [
          `${SiteConfig.NAME} ("we", "us") runs uvmeter.ai, a web analytics service. A script you add to your website reports visits to us; we label each pageview clean, suspect, bot or crawler and show you reports that count humans only.`,
          `These Terms are an agreement between you and ${SiteConfig.NAME}. If you use ${SiteConfig.NAME} for an organisation, you accept them on its behalf and confirm you are allowed to.`,
        ],
      },
      {
        id: 'eligibility',
        title: 'Eligibility',
        paragraphs: [
          `You must be at least 18 and able to enter a binding contract. You sign in with a Google account; keep it secure, because anyone using it can use your ${SiteConfig.NAME} account.`,
        ],
      },
      {
        id: 'service',
        title: 'The service',
        paragraphs: [
          'Reading our public pages is free. Adding sites and seeing reports requires signing in.',
          'Verdicts are automated estimates. Some bots will look human and, rarely, a person will look like a bot. We do not guarantee any particular result, and we cannot guarantee that Google AdSense or any other ad network will agree with our verdicts or will not act on your account. Those decisions are theirs.',
          'The ad guard and other features marked "Soon" are not available yet. Features may change over time.',
        ],
      },
      {
        id: 'plans',
        title: 'Plans and usage',
        paragraphs: [
          `${LegalContent.planSentence()} Current prices are always on the Pricing page.`,
          'Usage is the number of pageviews judged clean across all your sites in a calendar month (UTC). Visits judged suspect, bot or crawler are never counted toward your plan.',
          `We email you at 80% and 100% of your plan. Going over does not cost extra and recording continues up to twice your plan. At ${PlanCatalog.CAP_MULTIPLE * 100}%, we pause collection for all your sites until the first day of the next month (UTC), or until you move to a larger plan; visits in that time are not recorded. If you are over your plan two months in a row, we will ask you to move to a plan that fits.`,
          `We may rate-limit traffic that threatens the service, such as a flood of requests, to keep ${SiteConfig.NAME} running for everyone.`,
        ],
      },
      {
        id: 'billing',
        title: 'Billing, renewals and refunds',
        paragraphs: [
          'Prices are in US dollars. Waffo Pancake is the merchant of record for all purchases: it runs checkout, charges your payment method and handles sales tax and VAT, and its own terms apply to the payment.',
          'Paid plans renew every month or year until you cancel. You can cancel anytime from Plan & usage; your plan stays active until the end of the period you paid for, then your account moves to Free. Upgrades start as soon as payment goes through, and the unused part of your current period is credited. Downgrades take effect at the end of the paid period.',
          'If a renewal payment fails, we email you and Waffo Pancake tries again over the following days. If none of those tries succeeds, your paid plan ends and your account moves to Free. Sites over the Free limit keep collecting, but you cannot add more until you are within it.',
          `All payments are final, except duplicate charges, charges made after a cancellation took effect, and rights you have under mandatory consumer law. Please email ${SiteConfig.SUPPORT_EMAIL} before disputing a charge with your bank.`,
          'If we change a price, we will email you at least 30 days before the new price applies to your next renewal.',
        ],
      },
      {
        id: 'sites',
        title: 'Your websites and data',
        paragraphs: [
          'Only add websites that you own or are authorised to measure.',
          'You keep ownership of the analytics data collected from your websites. You give us a limited licence to process it only to provide the service to you. We do not sell it, and we do not use it to build profiles of people across websites.',
        ],
      },
      {
        id: 'visitors',
        title: 'Your visitors',
        paragraphs: [
          'When our script runs on your website, we process your visitors’ data on your behalf, and you decide what is collected by how you set it up. You are responsible for telling your visitors about it in your own privacy notice and for getting their consent where the law requires it. Our script sets a first-party cookie; the Privacy Policy lists everything it stores.',
          `Do not send personal data to ${SiteConfig.NAME}: no names, email addresses, phone numbers or other details that identify a person in user IDs, event properties or page addresses, and never sensitive data such as health or financial information.`,
        ],
      },
      {
        id: 'use',
        title: 'Acceptable use',
        paragraphs: [
          `You may not use ${SiteConfig.NAME} unlawfully; install it on websites you are not authorised to measure; send fake or generated traffic to it; probe, reverse or try to defeat its bot detection; scrape, overload or disrupt it; resell it as a competing service; or use its reports to track or target individual people.`,
        ],
      },
      {
        id: 'ip',
        title: 'Intellectual property',
        paragraphs: [
          `${SiteConfig.NAME} owns its brand and the hosted service. Where we publish source code, its own licence applies to that code. Your reports are yours to use for any lawful purpose.`,
        ],
      },
      {
        id: 'third',
        title: 'Third-party services',
        paragraphs: [
          `${SiteConfig.NAME} runs on Cloudflare, Railway and Supabase, uses Google for sign-in, Waffo Pancake for payments and Resend to send email. They receive the data needed to deliver the service, as described in the Privacy Policy.`,
        ],
      },
      {
        id: 'disclaimers',
        title: 'Disclaimers',
        paragraphs: ['The service is provided "as is", without warranties of accuracy, uptime or data preservation, to the extent the law allows.'],
      },
      {
        id: 'liability',
        title: 'Limitation of liability',
        paragraphs: [
          'We are not liable for indirect or consequential damages, including lost advertising revenue or actions an ad network takes on your account. Our total liability is limited to the greater of the amount you paid us in the three months before the claim, or USD 50.',
        ],
      },
      {
        id: 'indemnity',
        title: 'Indemnity',
        paragraphs: [
          `You agree to defend and indemnify ${SiteConfig.NAME} against claims arising from your websites, your visitors’ data you sent us, your misuse of the service, or your breach of these Terms.`,
        ],
      },
      {
        id: 'enforcement',
        title: 'Enforcement',
        paragraphs: [
          'If you break these Terms we may take proportionate action: a warning, rate limits, stopping collection for a site, suspending or closing your account, and reporting to the authorities where the law requires it.',
          `You can appeal within 30 days by emailing ${SiteConfig.SUPPORT_EMAIL} with "Appeal" in the subject line.`,
        ],
      },
      {
        id: 'termination',
        title: 'Closing your account',
        paragraphs: [
          `You can close your account at any time by emailing ${SiteConfig.SUPPORT_EMAIL} from the address you sign in with. Cancel any paid plan first; closing does not refund the current period.`,
          'After closing, your account and sites are deleted within 30 days. Visit data from your sites can no longer be reached and is deleted when it reaches the 24-month retention limit, or sooner if you ask.',
        ],
      },
      {
        id: 'changes',
        title: 'Changes to these Terms',
        paragraphs: [
          `We may update these Terms and will change the "Last updated" date. If a change affects paid plans, we will email you at least 30 days before it applies. Continuing to use ${SiteConfig.NAME} means you accept the updated Terms.`,
        ],
      },
      {
        id: 'general',
        title: 'General',
        paragraphs: [
          'These Terms are the entire agreement between you and us. If any part is unenforceable, the rest still applies. Not enforcing a right is not a waiver of it.',
          `These Terms are governed by the laws of the place where ${SiteConfig.NAME} principally operates. Mandatory consumer protections in your country still apply.`,
        ],
      },
      { id: 'contact', title: 'Contact', paragraphs: [SiteConfig.SUPPORT_EMAIL] },
    ],
  };

  static readonly PRIVACY: LegalDocument = {
    path: '/privacy',
    title: 'Privacy Policy',
    intro: `What ${SiteConfig.NAME} collects from customers and from visitors to their websites, how long we keep it, who we share it with, and your rights.`,
    sections: [
      {
        id: 'who',
        title: 'Who we are and who this covers',
        paragraphs: [
          `${SiteConfig.NAME} ("we", "us") runs uvmeter.ai, a web analytics service. Privacy questions and data requests go to ${SiteConfig.SUPPORT_EMAIL}.`,
          `This policy covers two groups. Customers are people who sign in to ${SiteConfig.NAME}; for their data we decide how it is used. Visitors are people who visit a website that uses ${SiteConfig.NAME}; for their data we act on behalf of that website’s owner, who decides how it is used. If you are a visitor, the website’s own privacy notice applies first, and its owner is the best person to ask. We will help them answer you.`,
        ],
      },
      {
        id: 'customers',
        title: 'What we collect from customers',
        paragraphs: [
          'From Google sign-in: your Google account ID, email address, name and profile picture address. We also keep when you last signed in, the sites you add (their names and domains), your plan and payment status from Waffo Pancake (never your full card number), and the emails you send us.',
        ],
      },
      {
        id: 'visitors',
        title: 'What the script collects from visitors',
        paragraphs: [
          'The page address (including any campaign tags and ad click IDs in it), the referring page, event names and properties the website sends, a random visitor ID and session ID, the website’s own user ID if it calls identify, screen size, browser language, and how long the page was visible.',
          'Five yes/no browser signals: whether the browser reports automation, whether automation tools left traces, whether the device and screen contradict each other, whether the visitor interacted with the page, and whether a hidden honeypot link was clicked.',
          'At our edge, from Cloudflare: country, region, city and time zone, the network (AS number and name), the data centre, HTTP protocol, TLS version and the browser’s user agent. The IP address is turned into keyed hashes of the address and of its network range (/24 for IPv4, /48 for IPv6) before anything is stored. We never store the IP address, and we do not fingerprint devices or track people across websites.',
        ],
      },
      {
        id: 'cookies',
        title: 'Cookies and storage',
        paragraphs: [
          `On websites that use ${SiteConfig.NAME}, the script sets one first-party cookie, _hm_vid, holding a random visitor ID for 13 months, with a copy in local storage. It keeps the current session in local storage (_hm_ses; a session ends after 30 minutes without activity or at midnight UTC) and, if the website calls identify, its user ID (_hm_uid). Nothing is shared across other websites.`,
          `On uvmeter.ai, a sign-in cookie (uvmeter_session) keeps you signed in for up to 30 days. uvmeter.ai measures its own traffic with ${SiteConfig.NAME}, so the script’s storage above applies here too. We use no advertising cookies.`,
        ],
      },
      {
        id: 'use',
        title: 'How we use information',
        paragraphs: [
          'To record visits and label them, show reports, keep you signed in, run billing and usage alerts, keep the service secure, answer your emails, and enforce our Terms. We do not sell personal data, build advertising profiles, or use your data to train AI models.',
        ],
      },
      {
        id: 'sharing',
        title: 'Who we share it with',
        paragraphs: [
          `Service providers that run ${SiteConfig.NAME} for us: Cloudflare (collection at the edge, queueing and our website), Railway (servers), Supabase (database), Google (sign-in), Waffo Pancake (payments) and Resend (account emails: usage alerts and billing notices; it receives your email address and the message). Each receives only what it needs. We also share information if the law requires it.`,
        ],
      },
      {
        id: 'retention',
        title: 'How long we keep it',
        paragraphs: [
          'Visit data is kept for 24 months and then deleted, a month at a time. Account data is kept while your account is open and deleted within 30 days after you close it; payment records are kept as long as tax law requires. Sign-in sessions end after 30 days.',
        ],
      },
      {
        id: 'security',
        title: 'Security',
        paragraphs: [
          'Connections are encrypted. IP addresses are hashed with a secret key at the edge, and sign-in tokens are stored only as hashes. Access to production data is limited. No method of transmission or storage is completely secure.',
        ],
      },
      {
        id: 'rights',
        title: 'Your choices and rights',
        paragraphs: [
          'Customers can ask us by email to access, correct, export or delete their data, or close their account.',
          'Visitors can ask the website’s owner, or email us and we will pass the request on and help. Depending on where you live, you may have the right to access, correct, delete or get a copy of your data, or to object to processing.',
        ],
      },
      {
        id: 'international',
        title: 'International processing',
        paragraphs: ['Your data may be processed in the United States and other countries, which may have different data-protection laws.'],
      },
      {
        id: 'children',
        title: 'Children',
        paragraphs: [
          `${SiteConfig.NAME} accounts are for adults. The script is not designed to collect information about children, and websites aimed at children should not use it.`,
        ],
      },
      {
        id: 'changes',
        title: 'Changes to this Policy',
        paragraphs: ['We may update this Policy and will change the "Last updated" date when we do. We will email customers about significant changes.'],
      },
      { id: 'contact', title: 'Contact', paragraphs: [`Privacy questions and data requests: ${SiteConfig.SUPPORT_EMAIL}`] },
    ],
  };

  /**
   * 「Plans and usage」第一段：四档的量、站点数与价格，取 `PlanCatalog`，免得改价时条款漏改。
   * 写法与设计稿逐字一致：`Free: 10,000 human pageviews a month and 2 sites. Starter: 100,000 and 10 sites, USD 9 a month or 90 a year. …`
   */
  private static planSentence(): string {
    return PlanCatalog.PLANS.map((plan, i) => {
      const views = i === 0 ? `${PlanCatalog.pageviewsText(plan)} human pageviews a month` : PlanCatalog.pageviewsText(plan);
      const price = plan.monthUsd === 0 ? '' : `, USD ${plan.monthUsd} a month or ${plan.yearUsd} a year`;
      return `${plan.name}: ${views} and ${plan.sites} sites${price}.`;
    }).join(' ');
  }

  /** 按文件取正文。 */
  static of(doc: LegalDoc): LegalDocument {
    return doc === 'terms' ? LegalContent.TERMS : LegalContent.PRIVACY;
  }
}
