/**
 * 前端 Worker（Cloudflare Workers 静态资源 + 路由逻辑；照 museify 的 `frontend/worker.ts`，2026-12-03 产品负责人：
 * 「学习一下 museify 项目……希望它能够实现 seo 的能力」，选了「公开页骨架 + 实时 SSR」）。
 *
 * 每个请求都先进这里（`run_worker_first: true`）：非正式主机名上每一条响应都要带 noindex，只有 Worker 改得了响应头。
 *
 * | 路径 | 怎么答 |
 * | --- | --- |
 * | `www.uvmeter.ai/*`、`http://…` | 301 到 `https://uvmeter.ai` 同一路径（`HostPolicy`） |
 * | `/api/*` | 原样转发到 backend（`ORIGIN_HOST`，`ApiProxy`） |
 * | `/robots.txt` | 正式站给产物里的那份（`public/robots.txt`）；别的主机名整站 `Disallow: /` |
 * | `/sitemap.xml`、`/llms.txt`、`/llms-full.txt`、`/<页>.md` | 只在正式站给（构建后一步写进产物）；别的主机名 404；`.md` 带指回 HTML 的 canonical 头 |
 * | 公开页（产物里预渲染过的 HTML），正式主机名 | 边缘缓存 → 实时 SSR → 失败退回预渲染的那份（`PageRenderer`） |
 * | 产物里有的其余文件（预览站上的公开页、JS / CSS / 图） | 静态资源层直出 |
 * | 应用里的路由（`config/routes.ts`），但不是文件 | SPA 外壳 `_shell.html`，200 |
 * | 其余 | SPA 外壳，**404**（客户端路由画 404 页） |
 *
 * 与 museify 不同的地方：
 * - 类型直接用 `@cloudflare/workers-types`（本包 tsconfig 已带，`Fetcher` / `ExecutionContext` / `caches.default`）；museify 的 tsconfig
 *   没带它，才写成结构类型。
 * - 没有旧页跳转表（还没有搬走过的公开页）；将来要有，照 museify 的 `config/redirects.ts` + `LegacyRedirects` 加。
 */
import routes from './config/routes';
// @ts-expect-error -- `vite build` 产出的 TanStack Start 服务端入口（`export default { fetch }`），没有类型声明；wrangler 打包时把它一起打进 Worker。
// ⚠️ 所以 `wrangler deploy --dry-run`（`make deploy-frontend-check`）之前要先构建过一次。
import startServer from './dist/server/server.js';
import { SiteDomain } from './src/core/site/domain';

interface Env {
  ASSETS: Fetcher;
  /** backend 的主机名（不带协议），`api.uvmeter.ai`。**留空 = `/api` 一律 503**：配置没到位要报出来，不能表现成 404 或悄悄转到别处。 */
  ORIGIN_HOST?: string;
  /**
   * 这一次部署的版本（`wrangler.json` 的 `version_metadata` 绑定，每次 `wrangler deploy` 一个新 id）。公开页的边缘缓存键带上它：
   * 缓存的 HTML 引用的是那一版带 hash 的 JS / CSS，发新版后旧文件就没了，不换键的话最多 5 分钟里有人拿到「能看、点不动」的旧页（meme 踩过）。
   */
  CF_VERSION_METADATA?: { id: string };
}

/** 正式站与非正式主机名的分别：哪些主机名算正式、怎么跳到规范地址、非正式站的 noindex。 */
class HostPolicy {
  private static readonly CANONICAL = new URL(SiteDomain.CANONICAL_ORIGIN);

  static isProduction(url: URL): boolean {
    return SiteDomain.PROD_HOSTS.includes(url.hostname);
  }

  /**
   * www → apex、http → https，都 301（与 canonical 一致，收录集中到一个地址）。只在正式主机名上做：
   * `*.workers.dev` 与本地 `wrangler dev` 照原样答，否则在本地测不了。
   */
  static redirectOf(url: URL): Response | null {
    if (!HostPolicy.isProduction(url)) return null;
    const canonical = HostPolicy.CANONICAL;
    if (url.hostname === canonical.hostname && url.protocol === canonical.protocol) return null;
    return Response.redirect(new URL(url.pathname + url.search, canonical).toString(), 301);
  }

  /** 非正式主机名上给每条响应加 `X-Robots-Tag: noindex`（HTML 里的 robots 是按正式站写的）；正式站原样返回。 */
  static finish(url: URL, response: Response): Response {
    if (HostPolicy.isProduction(url)) return response;
    // 静态资源层与 fetch 给的响应头是只读的，拷一份再改
    const copy = new Response(response.body, response);
    copy.headers.set('X-Robots-Tag', 'noindex, nofollow');
    return copy;
  }
}

/** 应用里有哪些路由（SPA 回退回 200 的那些；清单在 `config/routes.ts`）。 */
class AppRoutes {
  private static readonly PATTERNS: readonly RegExp[] = routes.map((path) => AppRoutes.toPattern(path));

  static has(pathname: string): boolean {
    const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
    return AppRoutes.PATTERNS.some((pattern) => pattern.test(path));
  }

  /** `/sites/:siteId` → 一段任意值。 */
  private static toPattern(path: string): RegExp {
    const body = path
      .split('/')
      .map((part) => (part.startsWith(':') ? '[^/]+' : part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')))
      .join('/');
    return new RegExp(`^${body}$`);
  }
}

/** SPA 外壳（TanStack Start 的 SPA 模式出的 `SiteDomain.SHELL_FILE`）。 */
class SpaShell {
  /**
   * 外壳的地址。⚠️ 不是根 `index.html`（那是预渲染的首页，拿它当外壳的话打开 `/sites` 会先闪一下首页）；
   * `drop-trailing-slash` 下 `_shell.html` 的地址是 `/_shell`（请求 `.html` 会被 307 掉后缀，2026-12-03 白屏就是这么来的）。
   */
  static readonly PATH = `/${SiteDomain.SHELL_FILE.replace(/\.html$/, '')}`;

  /**
   * 新建一个干净的 GET 去取（不带访客请求的条件头，否则可能拿到 304 空正文）。一律带 `X-Robots-Tag: noindex`：外壳的 `<head>`
   * 没有这一页的标题与 canonical，不声明的话 `/sites`、`/login` 会被当成一份空白页收录。拿不到 200 就报 500，不把空页面当成功页发出去。
   */
  static async serve(env: Env, url: URL, status: number): Promise<Response> {
    const shell = await env.ASSETS.fetch(new Request(new URL(SpaShell.PATH, url)));
    if (shell.status !== 200) {
      console.error('spa shell unavailable', { status: shell.status, location: shell.headers.get('location') });
      return new Response('SPA shell missing from static assets', { status: 500 });
    }
    const headers = new Headers(shell.headers);
    headers.set('X-Robots-Tag', 'noindex');
    headers.set('Content-Type', 'text/html; charset=utf-8');
    return new Response(shell.body, { status, headers });
  }
}

/** 给爬虫与 AI 读的文件：答案取决于主机名（同一份产物也会出现在预览域名上）。 */
class CrawlerFiles {
  private static readonly PROD_ONLY: ReadonlySet<string> = new Set(['/sitemap.xml', '/llms.txt', SiteDomain.LLMS_FULL_PATH]);

  /** 要补 `charset` 的纯文本文件（`.md` 另算）。 */
  private static readonly PLAIN_TEXT: ReadonlySet<string> = new Set(['/robots.txt', '/llms.txt', SiteDomain.LLMS_FULL_PATH]);

  /**
   * 是这几个文件就给出响应，否则 null。正式站上它们都是产物里的静态文件（`public/robots.txt` 与构建后一步写的），这里只补响应头。
   * 原来 robots / sitemap / llms.txt 是在这里现拼的；改成构建时从同一份页面清单（`PrerenderRoutes`）写好，不在两处各维护一遍。
   */
  static async answer(request: Request, url: URL, env: Env): Promise<Response | null> {
    const production = HostPolicy.isProduction(url);
    if (url.pathname === '/robots.txt' && !production) {
      return new Response('User-agent: *\nDisallow: /\n', { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
    const markdown = url.pathname.endsWith(SiteDomain.MARKDOWN_EXT);
    if ((CrawlerFiles.PROD_ONLY.has(url.pathname) || markdown) && !production) {
      return new Response('Not found', { status: 404 });
    }
    if (markdown) return CrawlerFiles.markdown(request, url, env);
    if (!CrawlerFiles.PLAIN_TEXT.has(url.pathname)) return null;
    const asset = await env.ASSETS.fetch(request);
    if (!asset.ok) return asset;
    // 静态资源层给 .txt 的类型不带编码；llms.txt 里有弯引号与破折号，按 Latin-1 猜会乱码（prow 线上实测）
    const response = new Response(asset.body, asset);
    response.headers.set('Content-Type', 'text/plain; charset=utf-8');
    return response;
  }

  /**
   * 一页的 Markdown 版本。补两个响应头：`text/markdown; charset=utf-8`；`Link: <HTML 页>; rel="canonical"`（内容与 HTML 页重复，
   * 告诉搜索引擎收 HTML 那份；不用 noindex —— 它就是给 AI 抓取器读的）。产物里没有这个文件（不是公开页）就照常 404。
   */
  private static async markdown(request: Request, url: URL, env: Env): Promise<Response> {
    const asset = await env.ASSETS.fetch(request);
    if (!asset.ok) return asset.status === 404 ? new Response('Not found', { status: 404 }) : asset;
    const page = url.pathname === SiteDomain.MARKDOWN_HOME ? '/' : url.pathname.slice(0, -SiteDomain.MARKDOWN_EXT.length);
    const response = new Response(asset.body, asset);
    response.headers.set('Content-Type', 'text/markdown; charset=utf-8');
    response.headers.set('Link', `<${SiteDomain.CANONICAL_ORIGIN}${page}>; rel="canonical"`);
    return response;
  }
}

/** TanStack Start 服务端入口的形状（`dist/server/server.js` 的默认导出）。 */
interface StartServer {
  fetch(request: Request): Promise<Response>;
}

/**
 * 公开页的**实时 SSR**（照 museify 0.1.30 / meme 0.1.4 线上验证过的做法）：公开页的内容将来来自后端时（价格、目录），改数据不用重发前端。
 *
 * 一个公开页的请求：边缘缓存命中 → 直接给；没命中 → 在 Worker 里跑 Start 的服务端渲染，成功就写缓存 {@link TTL_SECONDS} 秒再给；
 * 渲染失败、超时、不是 200 → **退回构建时预渲染的那份**。所以后端挂了公开页照常能开。
 * `.md`、sitemap、`llms.txt` 与构建检查仍是构建那一刻的 —— **改公开页的文字照旧要发前端**。
 *
 * - **只在正式主机名上 SSR**：本地 `wrangler dev` 要看 SSR 时用 `--host uvmeter.ai`（见 DEPLOY.md）；响应头 `X-Render: ssr`。
 * - **丢掉查询串**：预渲染的静态文件本来不看查询串，SSR 照这个语义，缓存键也只按路径，不会被 `?utm=` 打散。
 * - 公开页是游客视角（服务端 store 用匿名的 `ServerHttp`，身份在浏览器接管后才确认），同一路径人人一样，可以共用缓存；
 *   转发给 Start 的请求不带访客的 cookie。
 * - 缓存在每个机房各一份（`caches.default`），每个机房每页每 {@link TTL_SECONDS} 秒最多渲染一次。
 * - 与预渲染那份唯一的差别（2026-12-03 逐行比过）：少一段接管前的滚动位置恢复脚本。`@tanstack/router-core/scroll-restoration-script`
 *   的 exports 没有 `workerd` 条件，wrangler 打包时取到浏览器版（返回 null）。影响只是刷新时滚动位置在接管后才恢复；
 *   带锚点的地址浏览器自己会滚。不为此把整个 router 打进 SSR 包。
 * - ⚠️ 每次渲染约 5–11 ms CPU（meme 实测），Workers 免费版单次上限 10 ms，**要付费版**；超出 CPU 上限时平台直接报错（1102），
 *   **不会**退回预渲染（这里的兜底只接得住抛错、超时与非 200），所以发版后要看 Workers 的错误数与 CPU 分位数。
 */
class PageRenderer {
  /** 边缘缓存 5 分钟。 */
  private static readonly TTL_SECONDS = 300;

  /** 渲染超过 5 秒就放弃、给预渲染那份（后端慢或挂时，访客不该干等）。 */
  private static readonly TIMEOUT_MS = 5_000;

  /** 地址最后一段带扩展名（`/assets/index-…js`、`/logo.svg`）。 */
  private static readonly FILE_EXT = /\.[a-z0-9]+$/i;

  /**
   * 这个请求要实时渲染的话，返回兜底用的那份预渲染页；不该走 SSR 返回 null。条件：正式站、GET、静态资源层找得到一页 HTML（预渲染的公开页），
   * 外壳除外。静态资源层对带 `If-None-Match` 的请求会回 304（浏览器缓存过预渲染那份），这时不带条件头再取一次，确认是公开页就照样 SSR
   * （museify 的修正：只看 `asset.ok` 的话这批访客一直拿 304，看到的永远是旧页）。
   */
  static async pageOf(request: Request, url: URL, env: Env, asset: Response): Promise<Response | null> {
    if (request.method !== 'GET' || !HostPolicy.isProduction(url) || url.pathname === SpaShell.PATH) return null;
    if (asset.status === 304 && PageRenderer.FILE_EXT.test(url.pathname)) return null;
    const page = asset.status === 304 ? await env.ASSETS.fetch(new Request(new URL(url.pathname, url))) : asset;
    const html = page.ok && (page.headers.get('Content-Type') ?? '').startsWith('text/html');
    return html ? page : null;
  }

  static async serve(url: URL, env: Env, ctx: ExecutionContext, fallback: Response): Promise<Response> {
    // 全局 `caches` 的类型被 DOM 的 lib 盖住了（tsconfig 同时给浏览器代码用），`default` 是 Workers 才有的，在这里补上
    const cache = (caches as CacheStorage & { default: Cache }).default;
    const page = new Request(`${url.origin}${url.pathname}`, { method: 'GET' });
    // 缓存键按部署版本分开（见 `Env.CF_VERSION_METADATA`）：发版后旧版本缓存的页自然不再命中
    const version = env.CF_VERSION_METADATA?.id ?? 'unversioned';
    const key = new Request(`${page.url}?v=${encodeURIComponent(version)}`, { method: 'GET' });
    const hit = await cache.match(key);
    if (hit) return hit;

    const rendered = await PageRenderer.render(page).catch((error: unknown) => {
      console.error('ssr failed, serving the prerendered page', { path: url.pathname, error: String(error) });
      return null;
    });
    if (!rendered) return fallback;
    const response = new Response(rendered.body, rendered);
    // 给边缘缓存看的；浏览器照旧每次回来问（与静态资源层给 HTML 的行为一致，发版后不会看到旧页）
    response.headers.set('Cache-Control', `public, max-age=0, s-maxage=${PageRenderer.TTL_SECONDS}`);
    response.headers.set('X-Render', 'ssr');
    ctx.waitUntil(cache.put(key, response.clone()));
    return response;
  }

  /** 跑一遍 Start 的服务端渲染；不是 200 或超时都当失败（交给调用方退回预渲染）。 */
  private static async render(request: Request): Promise<Response | null> {
    const server = startServer as StartServer;
    const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), PageRenderer.TIMEOUT_MS));
    const response = await Promise.race([server.fetch(request), timeout]);
    if (response?.status !== 200) return null;
    // 流式渲染：整页读完再给，超时与缓存都按整页算（读的过程中出错也在这里暴露，而不是给访客半页）
    const html = await response.text();
    return new Response(html, { status: 200, headers: response.headers });
  }
}

/** `/api/*` 同源转发。 */
class ApiProxy {
  /**
   * 原样透传方法、body、头、cookie。登录态是 backend 种的 HttpOnly cookie（`uvmeter_session`），属于前端这个源，跨域直连会丢，
   * 所以 `/api` 必须同源经这里转发。⚠️ **不注入 `Authorization`**、**不改写 `Set-Cookie`**。
   */
  static forward(request: Request, url: URL, env: Env): Promise<Response> | Response {
    if (!env.ORIGIN_HOST) return new Response('backend origin not configured', { status: 503 });
    const target = new URL(url);
    target.protocol = 'https:';
    target.hostname = env.ORIGIN_HOST;
    target.port = '';
    return fetch(new Request(target, request));
  }
}

/** Workers 运行时要求的导出形态。 */
export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const redirect = HostPolicy.redirectOf(url);
    if (redirect) return redirect;
    if (url.pathname.startsWith('/api/')) return HostPolicy.finish(url, await ApiProxy.forward(request, url, env));
    const crawler = await CrawlerFiles.answer(request, url, env);
    if (crawler) return HostPolicy.finish(url, crawler);

    // 产物里有的文件直出（预渲染的公开页、分块、图）；`drop-trailing-slash` 下 `/pricing` 就是那一页
    const asset = await env.ASSETS.fetch(request);
    // 公开页：实时 SSR + 边缘缓存，失败退回这份预渲染的文件
    const page = await PageRenderer.pageOf(request, url, env, asset);
    if (page) return HostPolicy.finish(url, await PageRenderer.serve(url, env, ctx, page));
    if (asset.status !== 404) return HostPolicy.finish(url, asset);

    // 不是文件：应用里的路由回外壳 200；都不是就回外壳 404（状态码说真话，不用平台的 SPA 兜底 —— 那会让任何地址都回 200）
    const status = AppRoutes.has(url.pathname) ? 200 : 404;
    return HostPolicy.finish(url, await SpaShell.serve(env, url, status));
  },
} satisfies ExportedHandler<Env>;
