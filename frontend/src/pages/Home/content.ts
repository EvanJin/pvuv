import { SiteConfig } from '@/core/site/config';
import type { FaqItem } from '@/core/site/structured-data';

/**
 * 首页的文案数据（设计稿 01 Home）。只放「同一份内容被两处用到」的部分：
 * FAQ 同时画在页面上、写进 FAQPage 结构化数据，必须是同一份，否则搜索引擎看到的问答与页面不一致。
 * 计费问答不在这里：它们只在定价页（`PricingContent.FAQ`），两组不重叠。
 *
 * 诚实规则（设计稿保留的）：不写 guaranteed、不点名竞品、广告防护标 SOON、写明出错时照常出广告。
 *
 * Flow v2（2026-12-03）：「Is it a self-hosted analytics tool?」换成「Where is my data kept?」（不做自托管）。
 * 「Will ad blockers stop it?」的答案**偏离设计稿**：设计稿沿用了 v1「可以经自己域名的小代理转发」的说法，但同一版的安装指南
 * （06 #domain）写明代理会让网络层检测失效、暂不推荐（SOON）。两页不能互相矛盾，以指南的诚实说法为准。
 */
export class HomeContent {
  static readonly FAQ: readonly FaqItem[] = [
    {
      question: `Can ${SiteConfig.NAME} guarantee my AdSense account won’t be suspended?`,
      answer: `No. Google makes that decision with its own systems, and publishers stay responsible for their traffic. ${SiteConfig.NAME} helps you see invalid traffic early, find where it comes from and keep ads away from it.`,
    },
    {
      question: 'Does it change the AdSense code?',
      answer:
        'No. The ad guard only decides whether to add Google’s ad script to the page. It never edits, wraps or delays the script itself. If anything goes wrong it loads your ads as usual.',
    },
    {
      question: 'What counts as invalid traffic?',
      answer:
        'Visits that aren’t real people reading your pages: automated browsers, scripts on datacenter networks, click farms and accidental self-traffic. Self-declared crawlers like search engines are counted separately, not as bots.',
    },
    {
      question: 'Where is my data kept?',
      answer: `Visits are collected on Cloudflare’s network and stored in ${SiteConfig.NAME}’s database. IP addresses are hashed at the edge and never stored, and raw visits are deleted after 24 months. The Privacy Policy lists everything we keep.`,
      link: { text: 'Privacy Policy', to: '/privacy' },
    },
    {
      question: 'Will ad blockers stop it?',
      answer:
        'Some might. Serving the script from your own domain, so it isn’t on shared blocklists, is planned. A do-it-yourself proxy works today but weakens bot detection; the install guide explains why.',
      link: { text: 'install guide', to: '/docs/install-analytics-script' },
    },
  ];
}
