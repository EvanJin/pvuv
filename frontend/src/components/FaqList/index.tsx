import { Link } from '@tanstack/react-router';
import type React from 'react';
import type { FaqItem } from '@/core/site/structured-data';

/** 把答案里 `link.text` 那几个字换成站内链接；没有链接或没找到那几个字就原样返回。 */
class FaqAnswer {
  static render(item: FaqItem): React.ReactNode {
    if (!item.link) return item.answer;
    const at = item.answer.indexOf(item.link.text);
    if (at < 0) return item.answer;
    return (
      <>
        {item.answer.slice(0, at)}
        <Link to={item.link.to}>{item.link.text}</Link>
        {item.answer.slice(at + item.link.text.length)}
      </>
    );
  }
}

/**
 * 问答列表（设计稿 01 Home 与 07 Pricing 的 FAQ 共用）：原生 details/summary，不用 JS 也能展开，预渲染的 HTML 里答案完整可读。
 * 数据与 FAQPage 结构化数据同源（`StructuredData.faqPage` 收同一个数组）。
 */
export const FaqList: React.FC<{ items: readonly FaqItem[] }> = ({ items }) => (
  <div className="flex flex-col gap-2.5">
    {items.map((item) => (
      <details key={item.question} className="group rounded-btn border border-line bg-surface px-5 py-[18px]">
        <summary className="flex cursor-pointer list-none justify-between gap-4 text-[15px] font-semibold text-ink [&::-webkit-details-marker]:hidden">
          {item.question}
          <span aria-hidden="true" className="font-mono text-brand-text transition-transform group-open:rotate-45">
            +
          </span>
        </summary>
        <p className="mt-3 mb-0 text-sm leading-relaxed">{FaqAnswer.render(item)}</p>
      </details>
    ))}
  </div>
);
