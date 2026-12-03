import EntryLink from '@/layouts/PublicLayout/EntryLink';

/**
 * 收尾：主色整块 + 深色按钮（在主色上反过来用 ground 底 + brand-text 字，主按钮仍是这一屏唯一的强调）。已登录时按钮直接去站点列表。
 * 配色 E：块上的字是 on-brand 白（v1 在亮绿上用的是一个写死的深绿 #2B3A10，换色后去掉）。
 */
const Closing = () => (
  <section className="mx-auto max-w-[1200px] px-6 pb-[72px]">
    <div className="flex flex-wrap items-center justify-between gap-6 rounded-modal bg-brand p-10 text-on-brand">
      <div className="flex min-w-0 flex-[1_1_420px] flex-col gap-2">
        <h2 className="m-0 font-display text-[30px] font-bold tracking-[-0.02em]">See your invalid traffic this week</h2>
        <p className="m-0 text-[15px]">Sign in with Google, add your site, paste one line. Free to start.</p>
      </div>
      <EntryLink className="inline-flex min-h-12 items-center rounded-btn bg-ground px-5 text-[15px] font-semibold text-brand-text no-underline hover:text-brand-text-h">
        Start measuring for free →
      </EntryLink>
    </div>
  </section>
);

export default Closing;
