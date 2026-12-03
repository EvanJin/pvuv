import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { chromium } from 'playwright-core';
import { SiteDomain } from '@/core/site/domain';
import { SiteUrl } from '@/core/site/site-url';
import { type CapturedPage, type CheckIssue, PrerenderSettings } from './domain';
import { LlmsTxt } from './llms-txt';
import { PageCapture } from './page-capture';
import { PageMarkdown } from './page-markdown';
import { PrerenderRoutes } from './routes';
import { Sitemap } from './sitemap';
import { SnapshotCheck } from './snapshot-check';
import { StaticServer } from './static-server';

/**
 * 构建后一步（`bun run build` 里接在 `vite build` 后面；照 museify 的 `PostBuild`）。**只在宿主上跑**：要本机装的 Chrome。
 *
 * 公开页本身已由 `vite build` 预渲染好（`dist/client/<path>/index.html`）。这一步：
 *
 * 1. 逐页读预渲染出的 HTML，做构建检查（`SnapshotCheck`）；有一条 error 就一个文件都不写、退出码 1，构建跟着失败；
 * 2. 每页在无头 Chrome 里（关掉 JS）转成 Markdown，写 `dist/client/<页>.md` 与拼成的 `llms-full.txt`（GEO，见 `PageMarkdown`）；
 * 3. 写 `sitemap.xml` 与 `llms.txt`（与预渲染同一份页面清单 `PrerenderRoutes`）。
 *
 * 浏览器：`playwright-core`（只有驱动、不带浏览器，版本钉死）+ 本机装的 Chrome（`channel: 'chrome'`）。构建机没装 Chrome 时这里直接失败，
 * 装上即可；不改成下载 Playwright 自带的 Chromium（多一百多 MB 的下载，也多一个要跟着升级的东西）。
 */
class PostBuild {
  private readonly client = join(process.cwd(), PrerenderSettings.CLIENT_DIR);

  static main(): void {
    new PostBuild().run().then(
      (code) => process.exit(code),
      (error: unknown) => {
        console.error('[postbuild] failed:', error);
        process.exit(1);
      },
    );
  }

  async run(): Promise<number> {
    if (!existsSync(join(this.client, SiteDomain.SHELL_FILE))) {
      throw new Error(`${SiteDomain.SHELL_FILE} not found in ${this.client} — run \`vite build\` first`);
    }
    const { pages, issues } = await this.capture();
    issues.push(...SnapshotCheck.orphans(pages));
    for (const issue of issues) {
      const log = issue.level === 'error' ? console.error : console.warn;
      log(`[postbuild] ${issue.level.toUpperCase()} ${issue.path}: ${issue.message}`);
    }
    if (issues.some((issue) => issue.level === 'error')) {
      console.error('[postbuild] build checks failed; no files written');
      return 1;
    }
    await this.write(pages);
    console.log(`[postbuild] checked ${pages.length} pages; wrote .md files, sitemap.xml, llms.txt and llms-full.txt`);
    return 0;
  }

  /** 起静态服务器与无头 Chrome，逐页读 HTML、转 Markdown、跑检查。 */
  private async capture(): Promise<{ pages: CapturedPage[]; issues: CheckIssue[] }> {
    const server = new StaticServer(this.client);
    const origin = await server.start();
    const browser = await chromium.launch({ channel: 'chrome', headless: true });
    const pages: CapturedPage[] = [];
    const issues: CheckIssue[] = [];
    try {
      const capture = new PageCapture(browser, origin);
      for (const route of PrerenderRoutes.ALL) {
        try {
          const html = await readFile(join(this.client, route.path, 'index.html'), 'utf-8');
          const page = await capture.capture(route.path, html);
          issues.push(...SnapshotCheck.run(route, page));
          pages.push(page);
          console.log(`[postbuild] ${route.path} checked (${Math.round(html.length / 1024)} KB)`);
        } catch (error) {
          issues.push({ path: route.path, level: 'error', message: String(error) });
        }
      }
    } finally {
      await browser.close();
      await server.stop();
    }
    return { pages, issues };
  }

  private async write(pages: readonly CapturedPage[]): Promise<void> {
    for (const page of pages) {
      const file = join(this.client, SiteUrl.markdownPath(page.path));
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, PageMarkdown.document(page));
    }
    await writeFile(join(this.client, 'sitemap.xml'), Sitemap.render(PrerenderRoutes.ALL));
    await writeFile(join(this.client, 'llms.txt'), LlmsTxt.render(pages));
    await writeFile(join(this.client, SiteDomain.LLMS_FULL_PATH), LlmsTxt.renderFull(pages));
  }
}

PostBuild.main();
