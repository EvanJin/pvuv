import { observer } from 'mobx-react';
import { ButtonStyle } from '@/components/Button';
import { PlanCatalog } from '@/core/billing/plan-catalog';
import EntryLink from '@/layouts/PublicLayout/EntryLink';
import { useStores } from '@/stores';

/**
 * 指南结尾的一张卡（设计稿 06）：访客「Ready to see your own traffic?」→ 登录；已登录「Your dashboard is one paste away」→ 站点列表。
 * 这一页唯一的主按钮。
 */
const EndCta = observer(() => {
  const { auth } = useStores();
  return (
    <section className="flex flex-wrap items-center justify-between gap-4 rounded-[18px] border border-line bg-surface p-6">
      <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-1">
        <span className="font-display text-xl font-bold text-ink">
          {auth.isLoggedIn ? 'Your dashboard is one paste away' : 'Ready to see your own traffic?'}
        </span>
        <span className="text-sm text-muted">
          Free up to {PlanCatalog.pageviewsText(PlanCatalog.free())} human pageviews a month. Bots are never billed.
        </span>
      </div>
      <EntryLink className={`${ButtonStyle.of('primary', 'l')} no-underline hover:text-on-brand`} signedIn="Open your sites →">
        Start free →
      </EntryLink>
    </section>
  );
});

export default EndCta;
