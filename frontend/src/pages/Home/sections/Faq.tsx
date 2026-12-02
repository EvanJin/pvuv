import { HomeContent } from '@/pages/Home/content';
import SectionHeading from '@/pages/Home/sections/SectionHeading';

/** FAQ：原生 details/summary（不用 JS 也能展开，预渲染的 HTML 里答案完整可读）。内容与 FAQPage 结构化数据同源。 */
const Faq = () => (
  <section id="faq" className="mx-auto flex max-w-[860px] flex-col gap-6 px-6 py-16">
    <SectionHeading kicker="FAQ" title="Questions publishers ask" />
    <div className="flex flex-col gap-2.5">
      {HomeContent.FAQ.map((item) => (
        <details key={item.question} className="group rounded-btn border border-line bg-surface px-5 py-[18px]">
          <summary className="flex cursor-pointer list-none justify-between gap-4 text-[15px] font-semibold text-ink [&::-webkit-details-marker]:hidden">
            {item.question}
            <span aria-hidden="true" className="font-mono text-brand transition-transform group-open:rotate-45">
              +
            </span>
          </summary>
          <p className="mt-3 mb-0 text-sm leading-relaxed">{item.answer}</p>
        </details>
      ))}
    </div>
  </section>
);

export default Faq;
