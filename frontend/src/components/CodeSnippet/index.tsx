import { observer } from 'mobx-react';
import type React from 'react';
import { Button } from '@/components/Button';
import { useStores } from '@/stores';

interface CodeSnippetProps {
  code: string;
  showCopy?: boolean;
  /**
   * 给了就画成「标题栏 + 代码」的框（设计稿 06 安装指南：`HTML · PASTE IN <HEAD>` + 右上角小号 Copy）；
   * 不给就是控制台里的样子（代码块 + 下面一个「Copy code」按钮，设计稿 03g / 05）。
   */
  label?: string;
  /** 复制成功后的提示；不给用默认那句。指南页访客复制带占位符的代码时要提醒换掉 YOUR_SITE_ID。 */
  copiedMessage?: string;
  /** 代码里要上色的那一段（站点 ID：真 ID 用 brand-text，占位符用 amber）；必须原样出现在 `code` 里。 */
  mark?: { text: string; className: string };
}

/** 复制与代码正文的渲染（两种外观共用）。 */
class SnippetParts {
  /** 把 `mark.text` 那一段包成带颜色的 span；没有或没找到就原样返回。 */
  static body(code: string, mark?: CodeSnippetProps['mark']): React.ReactNode {
    if (!mark) return code;
    const at = code.indexOf(mark.text);
    if (at < 0) return code;
    return (
      <>
        {code.slice(0, at)}
        <span className={mark.className}>{mark.text}</span>
        {code.slice(at + mark.text.length)}
      </>
    );
  }
}

/**
 * 嵌入代码块 + 复制（设计稿 03g / 04b / 05 / 06）。复制成功报一句 toast；剪贴板不可用（非安全上下文）时
 * 提示手动选中复制，而不是假装成功。
 *
 * 代码块两种模式都是深色（KitV2 01，2026-12-04）：外框挂 `theme-dark`（tailwind.css 的深色孤岛），里面的 muted 标题、line 分隔、
 * 调用方传进来的 `mark` 颜色（brand-text / amber）都取深色值——浅色值放在 #0B0A10 上对比度不够。
 */
export const CodeSnippet: React.FC<CodeSnippetProps> = observer(({ code, showCopy = true, label, copiedMessage, mark }) => {
  const { ui } = useStores();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      ui.toast(copiedMessage ?? 'Copied. Paste it into your site’s <head>');
    } catch {
      ui.toast('Couldn’t copy automatically. Select the code and copy it');
    }
  };

  if (label) {
    return (
      <div className="theme-dark overflow-hidden rounded-[14px] border border-line bg-code">
        <div className="flex items-center justify-between border-b border-line py-2 pr-2 pl-3.5">
          <span className="font-mono text-[11px] tracking-[0.08em] text-muted">{label}</span>
          {showCopy ? (
            <button
              type="button"
              onClick={copy}
              className="min-h-8 cursor-pointer rounded-lg border border-line bg-surface px-2.5 text-xs font-semibold text-ink hover:bg-raised"
            >
              Copy
            </button>
          ) : null}
        </div>
        <pre className="m-0 whitespace-pre-wrap break-all p-4 font-mono text-[13px] leading-relaxed text-code-ink">{SnippetParts.body(code, mark)}</pre>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <pre className="theme-dark m-0 whitespace-pre-wrap break-all rounded-btn border border-line bg-code p-4 font-mono text-[13px] leading-relaxed text-code-ink">
        {SnippetParts.body(code, mark)}
      </pre>
      {showCopy ? (
        <div>
          <Button kind="ghost" onClick={copy}>
            Copy code
          </Button>
        </div>
      ) : null}
    </div>
  );
});
