import type { Browser } from 'playwright-core';
import { type CapturedPage, PrerenderSettings } from './domain';
import { PageMarkdown } from './page-markdown';

/**
 * 读一页预渲染出的 HTML，并在无头 Chrome 里把它转成 Markdown（照 museify）。
 *
 * **关掉 JavaScript 打开**：要转的是发出去的那份 HTML 本身，不是应用接管之后的样子（接管后会按这台机器的情况变，比如登录态）。
 * CSS 照常加载 —— `PageMarkdown` 按**算出来的 display** 判块 / 行内，得有样式。
 */
export class PageCapture {
  constructor(
    private readonly browser: Browser,
    private readonly origin: string,
  ) {}

  async capture(path: string, html: string): Promise<CapturedPage> {
    const context = await this.browser.newContext({ javaScriptEnabled: false, viewport: PrerenderSettings.VIEWPORT });
    try {
      const page = await context.newPage();
      await page.goto(`${this.origin}${path}`, { waitUntil: 'load' });
      const markdown = await page.evaluate(PageMarkdown.extract, PageMarkdown.args());
      const { title, description } = await page.evaluate(() => ({
        title: document.title,
        description: document.querySelector('meta[name="description"]')?.getAttribute('content') ?? '',
      }));
      return { path, title, description, html, markdown };
    } finally {
      await context.close();
    }
  }
}
