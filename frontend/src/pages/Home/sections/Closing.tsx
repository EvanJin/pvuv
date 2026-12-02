import { Link } from '@tanstack/react-router';

/** 收尾：亮绿整块 + 深色按钮（在亮绿上反过来用深色，主按钮仍是这一屏唯一的强调）。 */
const Closing = () => (
  <section className="mx-auto max-w-[1200px] px-6 pb-[72px]">
    <div className="flex flex-wrap items-center justify-between gap-6 rounded-modal bg-brand p-10 text-on-brand">
      <div className="flex min-w-0 flex-[1_1_420px] flex-col gap-2">
        <h2 className="m-0 font-display text-[30px] font-bold tracking-[-0.02em]">See your invalid traffic this week</h2>
        <p className="m-0 text-[15px] text-[#2B3A10]">Sign in with Google, add your site, paste one line.</p>
      </div>
      <Link
        to="/login"
        className="inline-flex min-h-12 items-center rounded-btn bg-ground px-5 text-[15px] font-semibold text-brand no-underline hover:text-brand-h"
      >
        Start measuring for free →
      </Link>
    </div>
  </section>
);

export default Closing;
