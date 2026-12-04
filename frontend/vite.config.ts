import tailwindcss from '@tailwindcss/vite';
import { tanstackStart } from '@tanstack/react-start/plugin/vite';
import viteReact from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { DevServer } from './config/dev-server';
import { PrerenderRoutes } from './scripts/prerender/routes';

/**
 * 构建配置（照 meme / museify 的 TanStack Start 写法）。
 *
 * - **公开页**（`scripts/prerender/routes.ts` 的 `PrerenderRoutes`）：构建时预渲染成真实 HTML；线上由 `worker.ts` 的 `PageRenderer`
 *   在正式主机名上实时 SSR（边缘缓存 5 分钟），渲染失败时退回这里预渲染的那份。服务端入口 `dist/server/server.js` 被 `worker.ts` import。
 * - **应用页**（控制台、登录，路由写 `ssr: false`）：落到 SPA 外壳 `_shell.html`，浏览器里渲染（要登录，没有收录价值）。
 *   外壳用一个不存在的地址生成：缺省的 `/` 与预渲染的首页同一个地址，外壳会被去重丢掉（meme 2026-10-27 实测）。
 * - 开发服务器不开 SPA 模式：dev 里公开页也走服务端渲染，接管（hydrate）不一致在 dev 里就报完整 diff。
 * - **构建期变量**（`define` 编进 JS，Cloudflare 的 vars 注入不进去，必须在跑构建的 shell 里就有值）：
 *   `UVMETER_APP_GOOGLE_CLIENT_ID`（Google OAuth 的 client_id，公开值）、`UVMETER_APP_INGEST_ORIGIN`（嵌入代码里 insight.js 的源）、`UVMETER_APP_SELF_SITE_ID`
 *   （本站自己在 Uvmeter 里的站点 ID，给了才在每页挂统计脚本）。读法集中在 `src/core/site/config.ts`。
 */
export default defineConfig(({ command }) => ({
  resolve: { tsconfigPaths: true },
  server: { proxy: DevServer.PROXY, allowedHosts: DevServer.ALLOWED_HOSTS },
  define: {
    'process.env.UVMETER_APP_GOOGLE_CLIENT_ID': JSON.stringify(process.env.UVMETER_APP_GOOGLE_CLIENT_ID ?? ''),
    'process.env.UVMETER_APP_INGEST_ORIGIN': JSON.stringify(process.env.UVMETER_APP_INGEST_ORIGIN ?? ''),
    'process.env.UVMETER_APP_SELF_SITE_ID': JSON.stringify(process.env.UVMETER_APP_SELF_SITE_ID ?? ''),
  },
  plugins: [
    DevServer.headers(),
    tailwindcss(),
    tanstackStart({
      spa: {
        enabled: command === 'build',
        maskPath: '/__shell',
        prerender: { outputPath: '/_shell.html' },
      },
      prerender: {
        enabled: true,
        crawlLinks: false,
        autoStaticPathsDiscovery: false,
        failOnError: true,
        autoSubfolderIndex: true,
      },
      pages: PrerenderRoutes.paths().map((path) => ({ path })),
    }),
    viteReact(),
  ],
}));
