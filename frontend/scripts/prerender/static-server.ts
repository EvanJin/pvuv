import { readFile, stat } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize, sep } from 'node:path';

/**
 * 构建后一步给无头 Chrome 发 `dist/client` 的小静态服务器（照 museify）：`/pricing` 发 `pricing/index.html`（同 Worker 的
 * `drop-trailing-slash`），其余照文件名发（样式表、字体 —— 转 Markdown 要按算出来的 display 判块 / 行内，得有样式）。对不上就 404。
 *
 * - 用 `node:http` 而不是 `Bun.serve`：frontend 的 tsconfig 只带 node 的类型，为一个构建脚本把 bun 的全局类型拉进浏览器代码的类型检查不值得；
 * - 只监听 127.0.0.1、端口由系统分配，不和开发环境的 5393 / 15200 撞；
 * - 页面是关掉 JavaScript 打开的（`PageCapture`），不会有接口请求。
 */
export class StaticServer {
  private static readonly TYPES: Readonly<Record<string, string>> = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.ico': 'image/x-icon',
    '.woff2': 'font/woff2',
    '.woff': 'font/woff',
    '.ttf': 'font/ttf',
    '.txt': 'text/plain; charset=utf-8',
    '.xml': 'application/xml; charset=utf-8',
  };

  private server: Server | null = null;

  /** @param root `dist/client` 的绝对路径。 */
  constructor(private readonly root: string) {}

  /** @returns 服务器的源，例如 `http://127.0.0.1:54321` */
  start(): Promise<string> {
    const server = createServer((req, res) => {
      void this.handle(req, res);
    });
    this.server = server;
    return new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', () => {
        const { port } = server.address() as AddressInfo;
        resolve(`http://127.0.0.1:${port}`);
      });
    });
  }

  stop(): Promise<void> {
    const server = this.server;
    if (!server) return Promise.resolve();
    this.server = null;
    return new Promise((resolve) => server.close(() => resolve()));
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const file = await this.fileFor(req.url ?? '/');
    if (!file) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    const type = StaticServer.TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': type });
    res.end(await readFile(file));
  }

  /** 请求路径对应的文件（目录取其中的 `index.html`）；没有、或越出根目录时为 null。 */
  private async fileFor(url: string): Promise<string | null> {
    const pathname = decodeURIComponent(new URL(url, 'http://localhost').pathname);
    const candidate = normalize(join(this.root, pathname));
    if (candidate !== this.root && !candidate.startsWith(this.root + sep)) return null;
    for (const path of [candidate, join(candidate, 'index.html')]) {
      try {
        if ((await stat(path)).isFile()) return path;
      } catch {
        // 不存在，试下一个
      }
    }
    return null;
  }
}
