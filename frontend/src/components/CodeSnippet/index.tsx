import { observer } from 'mobx-react';
import type React from 'react';
import { Button } from '@/components/Button';
import { useStores } from '@/stores';

/**
 * 嵌入代码块 + 「Copy code」（设计稿 03g / 04b / 05）。复制成功报一句 toast；剪贴板不可用（非安全上下文）时
 * 提示手动选中复制，而不是假装成功。
 */
export const CodeSnippet: React.FC<{ code: string; showCopy?: boolean }> = observer(({ code, showCopy = true }) => {
  const { ui } = useStores();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      ui.toast('Copied. Paste it into your site’s <head>');
    } catch {
      ui.toast('Couldn’t copy automatically. Select the code and copy it');
    }
  };
  return (
    <div className="flex flex-col gap-3">
      <pre className="m-0 whitespace-pre-wrap break-all rounded-btn border border-line bg-code p-4 font-mono text-[13px] leading-relaxed text-[#E6E8EB]">
        {code}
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
