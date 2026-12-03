import { existsSync, readdirSync } from 'node:fs';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { SiteDomain } from '@/core/site/domain';
import { SiteUrl } from '@/core/site/site-url';
import type { IndexNowPending } from '@root/scripts/prerender/domain';

/**
 * `bun run seo:indexnow [地址…] [--submit]`：把新发布 / 改过的页面报给 IndexNow（Bing、Yandex、Naver、Seznam 共用一个接口；照 museify）。
 *
 * 为什么要：ChatGPT 搜索、Copilot 用的是 Bing 的索引，Bing 收录得早，AI 搜索才引用得到（GEO）；Google 不认 IndexNow，
 * Google 那边靠 sitemap 与 Search Console。
 *
 * - 密钥是 `public/<32 位十六进制>.txt`（文件内容 = 文件名，IndexNow 用它确认站是我们的）。**它本来就是公开的**，不是秘密；
 *   换密钥 = 换掉这个文件、发一次前端。
 * - 手动用法：不给地址时报正式站 sitemap 里的全部页面；给了就只报这几个。**默认只打印不发**，`--submit` 才真的提交。
 * - **发版时自动报改过的页**（`package.json` 的 `deploy`）：构建 → `--changed`（**发布之前**，拿新产物每页的 `.md` 与正式站上的比，
 *   不同或正式站还没有的记进 `dist/indexnow-pending.json`）→ `wrangler deploy` → `--pending --submit`（发布之后读清单提交、删掉）。
 *   - 比 `.md` 而不比 HTML：HTML 里有每次构建都变的资源 hash，`.md` 是 `<main>` 正文 + 头，同一份源码两次构建逐字一致；
 *     页脚这类全站改动不在 `<main>` 里，不会让每一页都被报一遍（IndexNow 要求只报改过的地址）。
 *   - **比较失败（断网、正式站回 5xx）不挡发版**：不写清单、打一行警告，事后手动报。删掉的页面不报。
 *   - 第一次发版正式站还没有 `.md`（404）→ 全部当作新页报上去，这正是想要的。
 *   - 提交失败时清单留着，页面已经发布了，稍后重跑 `bun run seo:indexnow --pending --submit` 即可。
 */
class IndexNow {
  private static readonly ENDPOINT = 'https://api.indexnow.org/indexnow';
  private static readonly KEY_FILE = /^[a-f0-9]{32}\.txt$/;
  /** 待报清单：在 `dist/` 下但不在上传目录 `dist/client` 里（`wrangler.json` 的 `assets.directory`）。 */
  private static readonly PENDING_FILE = join(process.cwd(), 'dist', 'indexnow-pending.json');
  private static readonly CLIENT_DIR = join(process.cwd(), 'dist', 'client');
  /** 比较时取正式站 `.md` 的上限；正式站慢到这个份上就当比较失败，不挡发版。 */
  private static readonly FETCH_TIMEOUT_MS = 15_000;

  static async run(argv: readonly string[]): Promise<number> {
    if (argv.includes('--changed')) return IndexNow.compare();
    const submit = argv.includes('--submit');
    const pending = argv.includes('--pending');
    const key = IndexNow.key();
    if (!key) {
      console.error('public/ 里没有 IndexNow 密钥文件（<32 位十六进制>.txt）');
      return 1;
    }
    const urls = await IndexNow.urls(argv, pending);
    if (urls.length === 0) {
      console.log('IndexNow：这次没有内容改过的页面，不用报。');
      return 0;
    }
    const outside = urls.filter((url) => !url.startsWith(`${SiteDomain.CANONICAL_ORIGIN}/`));
    if (outside.length) {
      console.error(`只能报本站的地址：${outside.join(' ')}`);
      return 1;
    }
    console.log(`IndexNow ${urls.length} 个地址：\n${urls.join('\n')}`);
    if (!submit) {
      console.log('\n只是预览；确认后加 --submit 提交。');
      return 0;
    }
    const ok = await IndexNow.submit(key, urls);
    if (!ok && pending) {
      console.error('页面已经发布；IndexNow 没提交成功，清单留着，稍后重跑 bun run seo:indexnow --pending --submit');
    }
    if (ok && pending) await rm(IndexNow.PENDING_FILE, { force: true });
    return ok ? 0 : 1;
  }

  /** 这次要报的地址：待报清单、命令行给的、或正式站 sitemap 的全部。 */
  private static async urls(argv: readonly string[], pending: boolean): Promise<string[]> {
    if (pending) return IndexNow.readPending();
    const given = argv.filter((arg) => !arg.startsWith('--'));
    if (given.length === 0) return IndexNow.sitemap();
    return given.map((url) => (url.startsWith('/') ? SiteUrl.absolute(url) : url));
  }

  /** 真的提交：先确认线上的密钥文件对得上（发布之后才有），再 POST。 */
  private static async submit(key: string, urls: readonly string[]): Promise<boolean> {
    const keyLocation = `${SiteDomain.CANONICAL_ORIGIN}/${key}.txt`;
    const check = await fetch(keyLocation);
    if (!check.ok || (await check.text()).trim() !== key) {
      console.error(`${keyLocation} 在线上取不到或内容不对：先发一次前端`);
      return false;
    }
    const response = await fetch(IndexNow.ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ host: new URL(SiteDomain.CANONICAL_ORIGIN).host, key, keyLocation, urlList: urls }),
    });
    // 200 = 收下了；202 = 收下了、密钥还在验；其余见 https://www.indexnow.org/documentation
    console.log(`IndexNow 回 ${response.status} ${await response.text()}`);
    return response.status === 200 || response.status === 202;
  }

  /**
   * `--changed`：新产物 sitemap 里的每一页，本地 `.md` 与正式站的比，不同（或正式站 404）的写进待报清单。
   * 任何一页取不到（不是 404）就整个放弃：宁可这次不报，也不能把没改的页当成改过的报上去。
   */
  private static async compare(): Promise<number> {
    await rm(IndexNow.PENDING_FILE, { force: true });
    const sitemap = join(IndexNow.CLIENT_DIR, 'sitemap.xml');
    if (!existsSync(sitemap)) {
      console.warn('IndexNow：dist/client/sitemap.xml 不在（先构建），这次不报。');
      return 0;
    }
    const urls = IndexNow.locs(await readFile(sitemap, 'utf8'));
    const changed: string[] = [];
    try {
      for (const url of urls) {
        const path = SiteUrl.markdownPath(new URL(url).pathname);
        const local = await readFile(join(IndexNow.CLIENT_DIR, path), 'utf8');
        const live = await fetch(`${SiteDomain.CANONICAL_ORIGIN}${path}`, { signal: AbortSignal.timeout(IndexNow.FETCH_TIMEOUT_MS) });
        if (live.status === 404) {
          changed.push(url);
          continue;
        }
        if (!live.ok) throw new Error(`${path} 回 HTTP ${live.status}`);
        if ((await live.text()) !== local) changed.push(url);
      }
    } catch (error) {
      console.warn(
        `IndexNow：没法和正式站比较（${error instanceof Error ? error.message : error}），这次不自动报；发完可手动 bun run seo:indexnow <地址> --submit`,
      );
      return 0;
    }
    const pending: IndexNowPending = { comparedAt: new Date().toISOString(), urls: changed };
    await writeFile(IndexNow.PENDING_FILE, `${JSON.stringify(pending, null, 2)}\n`);
    console.log(
      changed.length
        ? `IndexNow：${changed.length} / ${urls.length} 页内容改过，发布后提交：\n${changed.join('\n')}`
        : `IndexNow：${urls.length} 页都与正式站相同，发布后不用报。`,
    );
    return 0;
  }

  /** 发布前写下的待报清单；没有（比较失败或被跳过）就是空。 */
  private static async readPending(): Promise<string[]> {
    if (!existsSync(IndexNow.PENDING_FILE)) return [];
    const pending = JSON.parse(await readFile(IndexNow.PENDING_FILE, 'utf8')) as IndexNowPending;
    return [...pending.urls];
  }

  private static key(): string | null {
    // 按 package.json 的脚本在 frontend 目录下跑
    const file = readdirSync(join(process.cwd(), 'public')).find((name) => IndexNow.KEY_FILE.test(name));
    return file ? file.slice(0, -'.txt'.length) : null;
  }

  private static async sitemap(): Promise<string[]> {
    return IndexNow.locs(await (await fetch(`${SiteDomain.CANONICAL_ORIGIN}/sitemap.xml`)).text());
  }

  private static locs(xml: string): string[] {
    return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1].trim());
  }
}

process.exit(await IndexNow.run(process.argv.slice(2)));
