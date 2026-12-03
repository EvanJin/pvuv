import { Link } from '@tanstack/react-router';
import type React from 'react';
import { Tag } from '@/components/Tag';
import SectionHeading from '@/pages/Home/sections/SectionHeading';

/**
 * 三步。第 3 步（广告防护）还没做，标 SOON，不承诺版本。
 * Flow v2：第 1 步不再说「no cookies banner tricks」（insight.js 确实种一个一方 cookie，见隐私政策），改为链到安装指南。
 */
class HowSteps {
  static readonly STEPS: ReadonlyArray<{ n: string; title: string; text: React.ReactNode; soon?: boolean }> = [
    {
      n: '01',
      title: 'Add one script tag',
      text: (
        <>
          Paste the snippet into your site’s head. It reports pageviews and a few yes/no browser signals — never raw fingerprints. The{' '}
          <Link to="/docs/install-analytics-script">install guide</Link> covers every setup.
        </>
      ),
    },
    {
      n: '02',
      title: 'Watch clean vs. bot traffic',
      text: 'Every visit gets a 0–100 score and a verdict: clean, suspect, bot or crawler. See which pages, sources and networks the bad traffic comes from.',
    },
    {
      n: '03',
      title: 'Load ads only for trusted visitors',
      text: 'Turn on the ad guard in shadow mode first: it logs what it would have blocked, so you can check the cost before it changes anything.',
      soon: true,
    },
  ];
}

const HowItWorks = () => (
  <section id="how" className="border-y border-line bg-surface">
    <div className="mx-auto flex max-w-[1200px] flex-col gap-8 px-6 py-16">
      <SectionHeading
        kicker="How it works"
        title="Look first, block later"
        lead="Blocking a real reader’s ads costs you real money, so nothing is blocked until you have seen your own traffic."
      />
      <div className="grid grid-cols-[repeat(auto-fit,minmax(260px,1fr))] gap-5">
        {HowSteps.STEPS.map((step) => (
          <div key={step.n} className="flex flex-col gap-2.5 rounded-card border border-line bg-ground p-6">
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs text-brand-text">{step.n}</span>
              {step.soon ? <Tag>Soon</Tag> : null}
            </div>
            <h3 className="m-0 font-display text-xl font-bold text-ink">{step.title}</h3>
            <p className="m-0 text-sm leading-relaxed">{step.text}</p>
          </div>
        ))}
      </div>
    </div>
  </section>
);

export default HowItWorks;
