/**
 * 前端 Worker（Cloudflare Workers 静态资源 + 少量路由逻辑，照 meme 的 frontend/worker.ts 精简）。
 *
 * 顺序：
 * 1. `/api/*` → 原样转发到 backend（`ORIGIN_HOST`，Railway 上的服务）：方法、body、头、cookie 都不动，
 *    不注入 Authorization，也不改写 Set-Cookie —— 会话 cookie 因此种在本站这个源上（同源是登录态能用的前提）；
 * 2. `/robots.txt`、`/sitemap.xml`、`/llms.txt` → 按请求的源现拼（不写死域名：正式站 uvmeter.ai 与 workers.dev 预览各自给出指向自己的地址）；
 * 3. 静态资源（含预渲染的首页 `/`）→ 直接给；
 * 4. 其余 → SPA 外壳 `_shell.html`：控制台路径回 200，认不出的路径回 404（浏览器里渲染 NotFound）。
 *
 * 非正式主机名（workers.dev 预览等，`CANONICAL_HOST` 以外）整站加 `X-Robots-Tag: noindex`，避免预览地址被收录。
 */
interface Env {
  ASSETS: Fetcher;
  /** backend 的主机名（不带协议），例如 `api.example.com`。 */
  ORIGIN_HOST: string;
  /** 正式站主机名，例如 `example.com`。 */
  CANONICAL_HOST: string;
}

class FrontWorker {
  /** 控制台与登录相关的路径（与 `src/routes` 一致）。站点 ID 是 8 位字母数字。 */
  private static readonly APP_ROUTE = /^\/(login|oauth\/callback|sites(\/[A-Za-z0-9]{8}(\/settings)?)?)\/?$/;

  static async handle(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const response = await FrontWorker.route(request, url, env);
    return FrontWorker.finish(response, url, env);
  }

  private static async route(request: Request, url: URL, env: Env): Promise<Response> {
    if (url.pathname.startsWith('/api/')) return FrontWorker.forward(request, url, env);
    if (url.pathname === '/robots.txt') return FrontWorker.text(CrawlFiles.robots(url.origin), 'text/plain');
    if (url.pathname === '/sitemap.xml') return FrontWorker.text(CrawlFiles.sitemap(url.origin), 'application/xml');
    if (url.pathname === '/llms.txt') return FrontWorker.text(CrawlFiles.llms(url.origin), 'text/plain');

    const asset = await env.ASSETS.fetch(request);
    if (asset.status !== 404) return asset;

    const shell = await FrontWorker.shell(url, env);
    // 外壳缺失时 shell() 给的是 500，原样返回，不能被下面改写成 200 / 404
    if (shell.status !== 200) return shell;
    const status = FrontWorker.APP_ROUTE.test(url.pathname) ? 200 : 404;
    return new Response(shell.body, { status, headers: shell.headers });
  }

  /**
   * 取 SPA 外壳（构建产物 `_shell.html`）。
   *
   * - 必须用 `/_shell` 取：`wrangler.json` 的 `html_handling: "drop-trailing-slash"` 会把 `/_shell.html` 307 到 `/_shell`，
   *   之前就是把这个 307（空正文 + `Location`）当成 200 发了出去，控制台各页白屏（2026-12-03 线上首发）；
   * - 新建一个干净的 GET：不带原请求的方法与条件头（`If-None-Match` 等），否则可能拿到 304 空正文；
   * - 拿不到 200 就直接报错，不再把空页面当成功页发出去。
   */
  private static async shell(url: URL, env: Env): Promise<Response> {
    const shell = await env.ASSETS.fetch(new Request(new URL('/_shell', url)));
    if (shell.status !== 200) {
      console.error('spa shell unavailable', { status: shell.status, location: shell.headers.get('location') });
      return new Response('SPA shell missing from static assets', { status: 500 });
    }
    return shell;
  }

  private static forward(request: Request, url: URL, env: Env): Promise<Response> | Response {
    if (!env.ORIGIN_HOST) return new Response('backend origin not configured', { status: 503 });
    const target = new URL(url);
    target.protocol = 'https:';
    target.hostname = env.ORIGIN_HOST;
    target.port = '';
    return fetch(new Request(target, request));
  }

  private static text(body: string, type: string): Response {
    return new Response(body, { headers: { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'public, max-age=3600' } });
  }

  private static finish(response: Response, url: URL, env: Env): Response {
    if (!env.CANONICAL_HOST || url.hostname === env.CANONICAL_HOST || url.pathname.startsWith('/api/')) return response;
    const headers = new Headers(response.headers);
    headers.set('X-Robots-Tag', 'noindex, nofollow');
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  }
}

/** 给爬虫的几个文件。可收录的公开页目前只有首页；控制台与登录页不收录（页面里也带了 noindex）。 */
class CrawlFiles {
  static robots(origin: string): string {
    return ['User-agent: *', 'Allow: /', 'Disallow: /sites', 'Disallow: /login', 'Disallow: /oauth/', '', `Sitemap: ${origin}/sitemap.xml`, ''].join(
      '\n',
    );
  }

  static sitemap(origin: string): string {
    return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${origin}/</loc></url>\n</urlset>\n`;
  }

  static llms(origin: string): string {
    return [
      '# Uvmeter',
      '',
      '> Self-hosted, privacy-friendly web analytics that scores every visit for bots and helps publishers keep invalid traffic away from their AdSense ads.',
      '',
      `- [Home](${origin}/): what it detects, how it works, FAQ`,
      '',
    ].join('\n');
  }
}

/** Workers 运行时要求的导出形态。 */
export default {
  fetch: (request: Request, env: Env) => FrontWorker.handle(request, env),
} satisfies ExportedHandler<Env>;
