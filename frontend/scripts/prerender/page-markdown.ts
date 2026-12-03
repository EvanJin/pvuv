import { LlmsMarkup } from '@/core/prerender/domain';
import { SiteDomain } from '@/core/site/domain';
import { SiteUrl } from '@/core/site/site-url';
import type { CapturedPage } from './domain';

/** {@link PageMarkdown.extract} 在页面里要用的参数（Playwright 只能把可序列化的值传进页面）。 */
interface ExtractArgs {
  /** 跳过整块的属性名（`LlmsMarkup.SKIP_ATTRIBUTE`）。 */
  readonly skipAttribute: string;
  /** 站内链接与图片改写成的正式源（`SiteDomain.CANONICAL_ORIGIN`）。 */
  readonly origin: string;
}

/**
 * 公开页的 Markdown 版本（GEO；地址规则见 `SiteDomain.MARKDOWN_EXT`），照 museify 的 `PageMarkdown`：在无头 Chrome 里把
 * `<main>` 的 DOM 转成 Markdown，写成 `dist/client/<页>.md`，再拼成 `llms-full.txt`。
 *
 * **从渲染好的 DOM 转，不另拼一份**：Markdown 与页面说的必须是同一份话，另拼就会两边各改各的。
 *
 * ## 取哪些、丢哪些
 *
 * - 只取 `<main>`：页头、页脚是全站外壳，每一页都一样（museify 取 `#root main`；本站的根组件直接渲染进 `<body>`，没有 `#root`）；
 * - 丢：脚本、样式、SVG、音视频、表单控件与按钮、`<nav>`、`aria-hidden="true"`（装饰）、带 `LlmsMarkup.SKIP` 的整块（首屏示意卡）；
 * - **算出来 `display: none` 的丢**（响应式的两份只留桌面宽度看得见的那份），**但带 `hidden` 属性的留**；
 *   FAQ 用 `<details>`，收起的回答在 DOM 里照常算出 display，会被留下 —— 它是正文；
 * - 站内链接改写成正式站的绝对地址；页内锚点（`#features` 这类）只留文字。
 *
 * ⚠️ {@link extract} 会被 Playwright **序列化成源码送进页面执行**：它只能用参数与浏览器的全局对象，不能引用本文件或任何
 * import 进来的东西（包括本类的其它成员）—— 所以写成一个自包含的箭头函数，辅助逻辑都是它的局部函数（这是对「不写自由函数」规矩的
 * 必要例外：它们不在模块级，也没法挪进类里）。
 */
export class PageMarkdown {
  /** 在页面里执行：`<main>`（没有就 `<body>`）→ Markdown 正文。 */
  static readonly extract = ({ skipAttribute, origin }: ExtractArgs): string => {
    const root = document.querySelector('main') ?? document.body;
    if (!root) return '';
    const dropped = new Set([
      'SCRIPT',
      'STYLE',
      'NOSCRIPT',
      'TEMPLATE',
      'SVG',
      'VIDEO',
      'AUDIO',
      'CANVAS',
      'IFRAME',
      'BUTTON',
      'INPUT',
      'SELECT',
      'TEXTAREA',
      'NAV',
    ]);
    const skipped = (el: Element): boolean => {
      const tag = el.tagName.toUpperCase();
      // 展开 / 收起的按钮（FAQ 的问题）是正文，别的按钮不是
      if (tag === 'BUTTON' && el.hasAttribute('aria-expanded')) return false;
      if (dropped.has(tag)) return true;
      if (el.getAttribute('aria-hidden') === 'true' || el.hasAttribute(skipAttribute)) return true;
      return getComputedStyle(el).display === 'none' && !el.hasAttribute('hidden');
    };

    /**
     * 块还是行内**按算出来的 display 判，不按标签名**：flex 里的一排 `<span>` 是分开的几行字，按标签名当行内会粘在一起。
     * `inline-block` / `inline-flex`（按钮样式的链接、标签）仍是行内，但前后补空格。
     */
    const flowOf = (el: Element): 'inline' | 'spaced' | 'block' => {
      const display = getComputedStyle(el).display;
      if (display === 'inline' || display === 'contents') return 'inline';
      if (display.startsWith('inline')) return 'spaced';
      return 'block';
    };

    /** 站内地址 → 正式站绝对地址；页内锚点 → null（只留文字）。 */
    const linkOf = (raw: string): string | null => {
      if (!raw || raw.startsWith('#')) return null;
      const url = new URL(raw, location.href);
      if (url.protocol === 'mailto:') return url.href;
      if (url.origin !== location.origin) return url.href;
      if (url.pathname === location.pathname && url.hash) return null;
      const path = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : url.pathname;
      return `${origin}${path}${url.hash}`;
    };

    /** 给 `**` / `_` 包裹时把首尾空白留在外面（`** x**` 不是加粗）。 */
    const wrap = (text: string, mark: string): string => {
      const match = text.match(/^(\s*)([\s\S]*?)(\s*)$/);
      if (!match?.[2]) return text;
      return `${match[1]}${mark}${match[2]}${mark}${match[3]}`;
    };

    const oneLine = (text: string): string => text.replace(/\s*\n\s*/g, ' ').trim();

    const children = (el: Element): string => [...el.childNodes].map(render).join('');

    const listOf = (el: Element, ordered: boolean): string => {
      const bodies = [...el.children]
        .filter((child) => child.tagName === 'LI' && !skipped(child))
        .map((item) =>
          children(item)
            .trim()
            .replace(/\n{2,}/g, '\n')
            .replace(/\n/g, '\n   '),
        )
        .filter((body) => body.length > 0);
      if (bodies.length === 0) return '';
      const lines = bodies.map((body, index) => `${ordered ? `${index + 1}.` : '-'} ${body}`);
      return `\n\n${lines.join('\n')}\n\n`;
    };

    const tableOf = (el: Element): string => {
      const rows = [...el.querySelectorAll('tr')].filter((row) => !skipped(row));
      if (rows.length === 0) return '';
      const cells = rows.map((row) =>
        [...row.children].filter((cell) => !skipped(cell)).map((cell) => oneLine(children(cell)).replace(/\|/g, '\\|')),
      );
      const width = Math.max(...cells.map((row) => row.length));
      const line = (row: string[]) => `| ${Array.from({ length: width }, (_, i) => row[i] ?? '').join(' | ')} |`;
      const caption = el.querySelector('caption');
      const head = [line(cells[0]), `| ${Array(width).fill('---').join(' | ')} |`];
      const body = cells.slice(1).map(line);
      const title = caption ? `${oneLine(children(caption))}\n\n` : '';
      return `\n\n${title}${[...head, ...body].join('\n')}\n\n`;
    };

    function render(node: Node): string {
      if (node.nodeType === Node.TEXT_NODE) return (node.textContent ?? '').replace(/\s+/g, ' ');
      if (node.nodeType !== Node.ELEMENT_NODE) return '';
      const el = node as Element;
      if (skipped(el)) return '';
      const tag = el.tagName.toUpperCase();
      const heading = tag.match(/^H([1-6])$/);
      if (heading) {
        const text = oneLine(children(el));
        return text ? `\n\n${'#'.repeat(Number(heading[1]))} ${text}\n\n` : '';
      }
      const inline = renderInline(el, tag);
      if (inline === null) return renderBlock(el, tag);
      const flow = flowOf(el);
      if (flow === 'block') return `\n\n${inline}\n\n`;
      return flow === 'spaced' ? ` ${inline} ` : inline;
    }

    /** 行内写法的标签（链接、图、加粗等）；不是这几种回 null。 */
    function renderInline(el: Element, tag: string): string | null {
      switch (tag) {
        case 'BR':
          return '\n';
        case 'A': {
          const text = oneLine(children(el));
          const href = linkOf(el.getAttribute('href') ?? '');
          if (!text) return '';
          return href ? `[${text}](${href})` : text;
        }
        case 'IMG': {
          const alt = (el.getAttribute('alt') ?? '').trim();
          const src = linkOf(el.getAttribute('src') ?? '');
          return alt && src ? `![${alt}](${src})` : '';
        }
        case 'STRONG':
        case 'B':
          return wrap(children(el), '**');
        case 'EM':
        case 'I':
          return wrap(children(el), '_');
        case 'CODE':
          return el.closest('pre') ? children(el) : `\`${children(el)}\``;
        default:
          return null;
      }
    }

    /** 有自己 Markdown 结构的块（列表、表格、引用）；其余元素按 {@link flowOf} 决定是不是另起一段。 */
    function renderBlock(el: Element, tag: string): string {
      switch (tag) {
        case 'PRE':
          return `\n\n\`\`\`\n${el.textContent ?? ''}\n\`\`\`\n\n`;
        case 'UL':
          return listOf(el, false);
        case 'OL':
          return listOf(el, true);
        case 'TABLE':
          return tableOf(el);
        case 'BLOCKQUOTE':
          return `\n\n${children(el)
            .trim()
            .split('\n')
            .map((line) => `> ${line}`)
            .join('\n')}\n\n`;
        case 'HR':
          return '\n\n---\n\n';
        default: {
          const flow = flowOf(el);
          if (flow === 'block') return `\n\n${children(el)}\n\n`;
          return flow === 'spaced' ? ` ${children(el)} ` : children(el);
        }
      }
    }

    return (
      render(root)
        .split('\n')
        // 行首空格是排版留下的（列表续行的缩进除外），行尾空格没有意义；行内多个空格是相邻的行内块各补了一个
        .map((line) =>
          line
            .replace(/^ +(?=\S)(?!(?:-|\d+\.) )/, '')
            .replace(/(\S) {2,}/g, '$1 ')
            .trimEnd(),
        )
        .join('\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
    );
  };

  /** 传给 {@link extract} 的参数。 */
  static args(): ExtractArgs {
    return { skipAttribute: LlmsMarkup.SKIP_ATTRIBUTE, origin: SiteDomain.CANONICAL_ORIGIN };
  }

  /**
   * 写进 `dist/client/<页>.md` 的整份文件：YAML 头（标题、正式地址、摘要 —— 读的人不用回 HTML 就知道这是哪一页、该引用哪个地址）+ 正文。
   * 值一律写成 JSON 字符串：JSON 字符串是合法的 YAML 双引号标量，标题里的冒号、引号不会把头部弄坏。
   */
  static document(page: CapturedPage): string {
    const front = [
      '---',
      `title: ${JSON.stringify(page.title.trim())}`,
      `url: ${JSON.stringify(SiteUrl.canonical(page.path))}`,
      `description: ${JSON.stringify(page.description.trim())}`,
      '---',
    ];
    return `${front.join('\n')}\n\n${page.markdown}\n`;
  }
}
