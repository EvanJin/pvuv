import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import appRoutes from '@root/config/routes';
import { PrerenderRoutes } from '@root/scripts/prerender/routes';

/**
 * 路由接线门禁，`bun run routes:check`（在 `bun run lint` 里；照 museify 的 `check-public-routes.ts`）。
 *
 * 一个地址要在几处登记，漏一处都不报错、只是悄悄出问题：
 *
 * | 漏了哪一处 | 后果 |
 * | --- | --- |
 * | `config/routes.ts` | Worker 把这个地址当成不存在：应用页回 404 状态码，公开页在预览站以外也一样 |
 * | `scripts/prerender/routes.ts` 的 `PrerenderRoutes`（只限公开页） | 不预渲染（线上只有空外壳）、不进 sitemap / `llms.txt`、没有 `.md`、构建检查查不到它 |
 *
 * 所以这里机械地对一遍：
 * - `src/routes/` 的每个页面路由（splat `$` 除外）== `config/routes.ts`（`$id` 段写成 `:id`）；
 * - 公开页（自己与所在的布局都**没有** `ssr: false` 的页面路由）== `PrerenderRoutes`。带参数的公开页还没有，出现了先报错，到时候再定怎么收录。
 *
 * 有一条 error 退出码 1。`@/…`、`@root/…` 别名由 bun 按 frontend 的 tsconfig `paths` 解析，所以要在 frontend 目录下跑。
 */
class RouteCheck {
  private static readonly ROUTES_DIR = 'src/routes';
  private static readonly FILE_ROUTE = /createFileRoute\(\s*'([^']+)'\s*\)/;
  private static readonly SPA_ONLY = /\bssr:\s*false\b/;
  /** 布局路由的段（`_console`）不占地址。 */
  private static readonly LAYOUT_SEGMENT = /^_[^/]+$/;

  private readonly errors: string[] = [];

  static run(): number {
    const check = new RouteCheck();
    check.compare();
    for (const error of check.errors) console.error(`[routes:check] ERROR ${error}`);
    if (check.errors.length > 0) return 1;
    console.log('[routes:check] route files, config/routes.ts and PrerenderRoutes agree');
    return 0;
  }

  private compare(): void {
    const files = this.routeIds();
    const spaLayouts = new Set([...files].filter(([, file]) => file.spaOnly && file.layout).map(([id]) => id));
    const pages = [...files].filter(([, file]) => !file.layout && !file.splat);
    const known = new Set(appRoutes);
    const declared = new Set<string>();
    const publicPaths = new Map<string, string>();

    for (const [id, file] of pages) {
      const path = this.pathOf(id);
      declared.add(path);
      if (!known.has(path)) this.errors.push(`${path} (${file.name}) is missing from config/routes.ts: the Worker will 404 it`);
      const insideSpa = [...spaLayouts].some((layout) => id.startsWith(`${layout}/`));
      if (!file.spaOnly && !insideSpa) publicPaths.set(path, file.name);
    }
    for (const path of known) {
      if (!declared.has(path)) this.errors.push(`config/routes.ts lists ${path} but no route file declares it`);
    }

    const listed = new Set(PrerenderRoutes.ALL.map((route) => route.path));
    for (const [path, file] of publicPaths) {
      if (path.includes(':')) {
        this.errors.push(`${file} is a public page with a parameter (${path}): decide how it is prerendered and listed before adding it`);
        continue;
      }
      if (!listed.has(path)) {
        this.errors.push(`${file} is a public page (no ssr: false) but ${path} is not in PrerenderRoutes: it will not be prerendered, in the sitemap or in llms.txt`);
      }
    }
    for (const path of listed) {
      if (!publicPaths.has(path)) {
        this.errors.push(`${path} is in PrerenderRoutes but is not a public route (missing, or marked ssr: false)`);
      }
    }
  }

  /** 路由 id → 文件信息（是不是布局、是不是 splat、写没写 `ssr: false`）。 */
  private routeIds(): Map<string, { name: string; spaOnly: boolean; layout: boolean; splat: boolean }> {
    const found = new Map<string, { name: string; spaOnly: boolean; layout: boolean; splat: boolean }>();
    for (const name of this.routeFiles(RouteCheck.ROUTES_DIR)) {
      const source = readFileSync(name, 'utf-8');
      const id = source.match(RouteCheck.FILE_ROUTE)?.[1];
      if (!id) continue;
      const last = id.split('/').filter(Boolean).at(-1) ?? '';
      found.set(id, {
        name,
        spaOnly: RouteCheck.SPA_ONLY.test(source),
        layout: RouteCheck.LAYOUT_SEGMENT.test(last),
        splat: last === '$',
      });
    }
    return found;
  }

  /** 路由 id → 地址：去掉布局段与结尾的 `/`，`$id` → `:id`（`/_console/sites/$siteId/` → `/sites/:siteId`）。 */
  private pathOf(id: string): string {
    const segments = id
      .split('/')
      .filter((segment) => segment && !RouteCheck.LAYOUT_SEGMENT.test(segment))
      .map((segment) => (segment.startsWith('$') ? `:${segment.slice(1)}` : segment));
    return `/${segments.join('/')}`;
  }

  private routeFiles(dir: string): string[] {
    return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) return this.routeFiles(full);
      return /\.tsx?$/.test(entry.name) && !entry.name.startsWith('-') ? [full] : [];
    });
  }
}

process.exit(RouteCheck.run());
