import tailwindcss from '@tailwindcss/vite';
import { tanstackStart } from '@tanstack/react-start/plugin/vite';
import viteReact from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { DevServer } from './config/dev-server';

/**
 * 构建配置（照 meme 的 TanStack Start 写法）。
 *
 * - **公开页预渲染**：只有 `/`（落地页，要被搜索引擎收录）在构建时渲染成静态 HTML；
 * - **控制台走 SPA 外壳**：其余路径由 `worker.ts` 回 `_shell.html`，浏览器里渲染（要登录，没有收录价值）。
 *   外壳用一个不存在的地址生成：缺省的 `/` 与预渲染的首页同一个地址，外壳会被去重丢掉（meme 2026-10-27 实测）。
 * - **构建期变量**（`define` 编进 JS，Cloudflare 的 vars 注入不进去，必须在跑构建的 shell 里就有值）：
 *   `UVMETER_APP_GOOGLE_CLIENT_ID`（Google OAuth 的 client_id，公开值）、`UVMETER_APP_PUBLIC_ORIGIN`（站点正式地址，
 *   canonical 与结构化数据用）、`UVMETER_APP_INGEST_ORIGIN`（嵌入代码里 insight.js 的源）。读法集中在 `src/core/site/config.ts`。
 */
export default defineConfig(({ command }) => ({
  resolve: { tsconfigPaths: true },
  server: { proxy: DevServer.PROXY },
  define: {
    'process.env.UVMETER_APP_GOOGLE_CLIENT_ID': JSON.stringify(process.env.UVMETER_APP_GOOGLE_CLIENT_ID ?? ''),
    'process.env.UVMETER_APP_PUBLIC_ORIGIN': JSON.stringify(process.env.UVMETER_APP_PUBLIC_ORIGIN ?? ''),
    'process.env.UVMETER_APP_INGEST_ORIGIN': JSON.stringify(process.env.UVMETER_APP_INGEST_ORIGIN ?? ''),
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
      pages: [{ path: '/' }],
    }),
    viteReact(),
  ],
}));
