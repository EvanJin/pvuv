import type { Plugin, ProxyOptions } from 'vite';
// 相对路径：Vite 打包配置文件时不认 `@/` 别名（同 `worker.ts` 引 `SiteDomain` 的写法）
import { SiteDomain } from '../src/core/site/domain';

/**
 * 开发服务器（`vite dev`）的 `/api` 代理、允许的主机名与响应头（照 meme 的 `config/dev-server.ts`）。
 *
 * - `/api` 同源转给 backend，**只透传**：登录态是 backend 种在这个源上的 HttpOnly cookie（`uvmeter_session`），
 *   跨域直连会因为不带 cookie 表现为「登录了又像没登录」。目标默认 compose 里的服务名 `backend:15200`；
 *   在宿主上直接跑 dev 时用 `FRONTEND_PROXY_TARGET=http://localhost:15200`。
 *   经本地开发隧道来的 Waffo 回调（`/api/billing/webhooks/waffo`）也走这里：代理按字节流转发请求体、请求头原样带上，验签不受影响。
 * - `Cache-Control: no-store`：dev 挂在隧道（Cloudflare）后面时，别让中间层缓存开发中的页面、脚本与 `/api`；
 *   `public/` 里的图片、字体例外，见 {@link REVALIDATED}；
 * - `X-Robots-Tag: noindex, nofollow`：开发站不进索引；
 * - `/robots.txt` 整站 `Disallow: /`：隧道直连这里、不经过 Worker，否则拿到的是 `public/robots.txt`（正式站那份）。
 *
 * 只在 dev 生效：`vite build` 不经过这里。生产的 `/api` 转发与非正式主机名的 robots 在 `worker.ts`。
 */
export class DevServer {
  /**
   * 允许的 Host 头。Vite 默认只认 localhost / IP，经隧道打开会被挡成「Blocked request. This host is not allowed」。
   * 只放开发隧道这一个名字，不写 `true`：Host 检查是 Vite 防 DNS 重绑定的那道门。
   *
   * 隧道 `uvmeter-dev`（2026-12-04，配置 `~/.cloudflared/uvmeter-dev.yml`，见 `docs/dev/tunnel.md`）；
   * 换隧道域名时与 Makefile 的 `TUNNEL_CONFIG` 一起改。
   */
  static readonly ALLOWED_HOSTS = ['dev.uvmeter.ai'];

  static readonly PROXY: Record<string, ProxyOptions> = {
    '/api/': {
      target: process.env.FRONTEND_PROXY_TARGET ?? 'http://backend:15200',
      changeOrigin: true,
    },
  };

  /**
   * `public/` 里的图片、字体：浏览器留副本、每次用前拿 ETag 问一次（`private, no-cache`，没变就回 304 不重下）。
   * 一律 `no-store` 时每次刷新都经隧道把图重下一遍（meme 2026-10-27）。`private` 让 Cloudflare 不存；
   * 不用 `max-age`：换了图下一次刷新就要看到。
   */
  private static readonly REVALIDATED = /\.(?:jpe?g|png|webp|avif|gif|svg|ico|woff2?|ttf)$/i;

  static headers(): Plugin {
    return {
      name: 'uvmeter:dev-headers',
      apply: 'serve',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          const path = (req.url ?? '').split('?')[0];
          if (path === '/robots.txt') {
            res.setHeader('Content-Type', 'text/plain; charset=utf-8');
            res.setHeader('Cache-Control', 'no-store');
            res.end(SiteDomain.ROBOTS_DISALLOW_ALL);
            return;
          }
          const cacheControl = DevServer.REVALIDATED.test(path) ? 'private, no-cache' : 'no-store';
          res.setHeader('Cache-Control', cacheControl);
          res.setHeader('X-Robots-Tag', 'noindex, nofollow');
          // 在响应头真正写出前再写一次：Vite 处理 `/tailwind.css` 这类模块时会把 Cache-Control 改回 `no-cache`，
          // Cloudflare 就按 `.css` 后缀缓存 4 小时，隧道上看到的一直是旧样式（meme 2026-10-28 查出）
          const writeHead = res.writeHead.bind(res);
          res.writeHead = ((...args: Parameters<typeof res.writeHead>) => {
            res.setHeader('Cache-Control', cacheControl);
            return writeHead(...args);
          }) as typeof res.writeHead;
          next();
        });
      },
    };
  }
}
