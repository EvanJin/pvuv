import { Link } from '@tanstack/react-router';
import { Kicker } from '@/components/Card';
import { ContentsList } from '@/components/ContentsList';
import { DateFormat } from '@/core/format/number-format';
import { SiteConfig } from '@/core/site/config';
import { Cx } from '@/core/ui/cx';
import PublicLayout from '@/layouts/PublicLayout';
import { LegalContent, type LegalDoc } from '@/pages/Legal/content';

/** 左上角 Terms | Privacy 的两项。 */
class LegalTabs {
  static readonly TABS: ReadonlyArray<{ doc: LegalDoc; to: '/terms' | '/privacy'; label: string }> = [
    { doc: 'terms', to: '/terms', label: 'Terms' },
    { doc: 'privacy', to: '/privacy', label: 'Privacy' },
  ];
}

/**
 * 服务条款 `/terms` 与隐私政策 `/privacy`（设计稿 08 / 09，照 Meme Remix 的 P8 版式）：左栏 Terms | Privacy 切换 + 目录，
 * 右栏文件：LEGAL kicker · 唯一的 H1（文件名）· Last updated · 第一段（兼作 description）· 编号各节 · 末尾联系方式。
 *
 * 两份文件是两个地址、各自可收录，所以左上角的切换是两个**链接**（`aria-current`），不是同一页里的按钮（设计稿里画成了分段按钮）。
 * 正文在 `LegalContent`（文件头列着这两页上线前必须做完的能力）。
 *
 * @param doc 哪一份文件
 */
const Legal = ({ doc }: { doc: LegalDoc }) => {
  const legal = LegalContent.of(doc);
  const contents = legal.sections.map((section, i) => ({ id: section.id, label: `${i + 1}. ${section.title}` }));

  return (
    <PublicLayout current="legal">
      <main className="mx-auto box-border flex w-full max-w-[1200px] flex-auto flex-wrap items-start gap-12 px-6 pt-10 pb-[72px]">
        <nav aria-label="Legal documents" className="flex min-w-0 max-w-[260px] flex-[1_1_220px] flex-col gap-4 md:sticky md:top-[97px]">
          <div className="inline-flex gap-1 self-start rounded-btn bg-line2 p-1">
            {LegalTabs.TABS.map((tab) => (
              <Link
                key={tab.doc}
                to={tab.to}
                aria-current={tab.doc === doc ? 'page' : undefined}
                className={Cx.join(
                  'rounded-[9px] px-3.5 py-[7px] text-[13px] font-semibold no-underline',
                  tab.doc === doc ? 'bg-raised text-ink hover:text-ink' : 'text-muted hover:text-ink',
                )}
              >
                {tab.label}
              </Link>
            ))}
          </div>
          <ContentsList title="Contents" items={contents} />
        </nav>

        <article className="flex min-w-0 max-w-[760px] flex-[999_1_560px] flex-col gap-7">
          <header className="flex flex-col gap-2.5 border-b border-line pb-6">
            <Kicker>Legal</Kicker>
            <h1 className="m-0 font-display text-[44px] font-bold tracking-[-0.03em] text-ink max-md:text-[34px]">{legal.title}</h1>
            <p className="m-0 text-sm text-muted">
              Last updated <time dateTime={LegalContent.UPDATED}>{DateFormat.calendarDayLong(LegalContent.UPDATED)}</time>
            </p>
            <p className="m-0 text-base leading-[1.65]">{legal.intro}</p>
          </header>
          {legal.sections.map((section, i) => (
            <section key={section.id} id={section.id} className="flex flex-col gap-2.5">
              <h2 className="m-0 font-display text-[22px] font-bold tracking-[-0.01em] text-ink">
                {i + 1}. {section.title}
              </h2>
              {section.paragraphs.map((paragraph) => (
                <p key={paragraph} className="m-0 text-[15px] leading-[1.75]">
                  {paragraph}
                </p>
              ))}
            </section>
          ))}
          <p className="mt-3 mb-0 border-t border-line pt-5 text-sm text-muted">
            Questions about this document: <a href={`mailto:${SiteConfig.SUPPORT_EMAIL}`}>{SiteConfig.SUPPORT_EMAIL}</a>
          </p>
        </article>
      </main>
    </PublicLayout>
  );
};

export default Legal;
