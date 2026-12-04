/**
 * 站点本身的事实：正式地址、哪些主机名算正式环境、Markdown 版本与 `llms-full.txt` 的地址规则、SPA 外壳的文件名。
 *
 * **这个文件不 import 任何东西**：`worker.ts` 由 wrangler 直接打包（不认 `@/` 别名、没有 Vite 的 `define`），
 * 构建后一步（`scripts/prerender`）由 bun 跑，页面由 Vite 打包 —— 三处都从这里取同一份规则（照 museify 的 `core/site/domain.ts`）。
 */
export class SiteDomain {
  /**
   * 正式站的源（2026-12-03 定为 `uvmeter.ai`）。canonical、og:url、sitemap、`.md` 头部的地址**一律**用它拼，不看当前主机名：
   * `*.workers.dev` 预览、本地 `wrangler dev` 上的页面也指向正式地址，搜索引擎才不会把它们当成另一份内容。末尾不带 `/`。
   *
   * 原来是构建期变量 `UVMETER_APP_PUBLIC_ORIGIN` + Worker 的 `CANONICAL_HOST`：域名定了之后两处各配一遍只会配错，改成写死在这里。
   */
  static readonly CANONICAL_ORIGIN = 'https://uvmeter.ai';

  /**
   * 正式环境的主机名。只有这些主机名上：公开页走实时 SSR、给 sitemap / `llms.txt` / `.md`、允许收录；
   * `www` 与 `http` 在 Worker 里 301 到 {@link CANONICAL_ORIGIN}。其余主机名（预览、本地）整站 noindex。
   */
  static readonly PROD_HOSTS: readonly string[] = ['uvmeter.ai', 'www.uvmeter.ai'];

  /**
   * 非正式主机名上的 `robots.txt`：整站不让抓。`noindex` 只管不收、不管不抓；预览主机名由 `worker.ts` 给，
   * 本地开发隧道（`dev.uvmeter.ai`）直连 Vite、不经过 Worker，由 `config/dev-server.ts` 给（照 meme 2026-12-01：
   * 隧道原来拿到的是正式站那份，GSC 抓取统计里开发隧道占了约两成）。
   */
  static readonly ROBOTS_DISALLOW_ALL = 'User-agent: *\nDisallow: /\n';

  /**
   * 公开页的 Markdown 版本（GEO：AI 答案引擎读 Markdown 比读版面可靠，llmstxt.org 的提案是「同一地址加 `.md`」）：
   * `/pricing` → `/pricing.md`；首页没有路径可接，用 {@link MARKDOWN_HOME}。由构建后一步写出，页面 `<head>` 用 `rel="alternate"` 指向它，
   * Worker 给它加指回 HTML 的 canonical 响应头。
   */
  static readonly MARKDOWN_EXT = '.md';
  static readonly MARKDOWN_HOME = '/index.md';

  /** 全部公开页的 Markdown 拼成的一个文件（llmstxt.org 提案里的 `llms-full.txt`），与 `llms.txt` 并排。 */
  static readonly LLMS_FULL_PATH = '/llms-full.txt';

  /**
   * SPA 外壳（TanStack Start 的 SPA 模式出的，`vite.config.ts` 的 `spa.prerender.outputPath`）。控制台、登录这些应用页都落到它。
   * ⚠️ 取它要用 `/_shell`：`wrangler.json` 的 `html_handling: "drop-trailing-slash"` 会把 `/_shell.html` 307 掉后缀
   * （2026-12-03 线上首发时就是把这个 307 当页面发了出去，控制台白屏）。
   */
  static readonly SHELL_FILE = '_shell.html';
}
