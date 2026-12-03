/**
 * 页面给 Markdown 版本（`scripts/prerender/page-markdown.ts`）的标记（照 museify 的 `LlmsMarkup`）：带这个属性的元素整块**不进**
 * `/<页>.md` 与 `llms-full.txt`，页面上照常显示。给「画出来才有意义、读成文字是噪音或误导」的东西用 —— 示意卡里的假数字
 * （首屏那张 SAMPLE DATA 卡读成文字，AI 引擎会当成真实数据引用）。装饰性元素用 `aria-hidden` 就够了，转换本来就跳过它。
 *
 * 用法：`<figure {...LlmsMarkup.SKIP}>`。
 */
export class LlmsMarkup {
  static readonly SKIP_ATTRIBUTE = 'data-llms-skip';
  static readonly SKIP = { [LlmsMarkup.SKIP_ATTRIBUTE]: '' } as const;
}
