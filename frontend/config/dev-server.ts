import type { Plugin, ProxyOptions } from 'vite';

/**
 * 开发服务器（`vite dev`）的 `/api` 代理与响应头（照 meme 的 `config/dev-server.ts`）。
 *
 * - `/api` 同源转给 backend，**只透传**：登录态是 backend 种在这个源上的 HttpOnly cookie（`uvmeter_session`），
 *   跨域直连会因为不带 cookie 表现为「登录了又像没登录」。目标默认 compose 里的服务名 `backend:15200`；
 *   在宿主上直接跑 dev 时用 `FRONTEND_PROXY_TARGET=http://localhost:15200`。
 * - `X-Robots-Tag: noindex`：开发站不进索引。
 *
 * 只在 dev 生效：`vite build` 不经过这里。生产的 `/api` 转发在 `worker.ts`。
 */
export class DevServer {
  static readonly PROXY: Record<string, ProxyOptions> = {
    '/api/': {
      target: process.env.FRONTEND_PROXY_TARGET ?? 'http://backend:15200',
      changeOrigin: true,
    },
  };

  static headers(): Plugin {
    return {
      name: 'uvmeter:dev-headers',
      apply: 'serve',
      configureServer(server) {
        server.middlewares.use((_req, res, next) => {
          res.setHeader('X-Robots-Tag', 'noindex, nofollow');
          next();
        });
      },
    };
  }
}
