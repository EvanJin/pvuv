import { SiteConfig } from '@/core/site/config';

/**
 * 首页的文案数据（设计稿 01 Home，产品负责人 2026-12-02 确认）。只放「同一份内容被两处用到」的部分：
 * FAQ 同时画在页面上、写进 FAQPage 结构化数据，必须是同一份，否则搜索引擎看到的问答与页面不一致。
 *
 * 诚实规则（设计稿保留的）：不写 guaranteed、不点名竞品、广告防护标 SOON、写明出错时照常出广告。
 */
export class HomeContent {
  static readonly FAQ: ReadonlyArray<{ question: string; answer: string }> = [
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
      question: 'Is it a self-hosted analytics tool?',
      answer:
        'Yes. It runs on your own Cloudflare account and PostgreSQL database. Visits are collected at the edge and stored only where you run it.',
    },
    {
      question: 'Will ad blockers stop it?',
      answer:
        'Some might. You can serve the script and collection endpoint from your own domain through a small proxy, so it isn’t on a shared blocklist.',
    },
  ];
}
