import type React from 'react';
import { useEffect } from 'react';
import { Cx } from '@/core/ui/cx';
import type { PublicArea } from '@/layouts/PublicLayout/public-area';
import SiteFooter from '@/layouts/PublicLayout/SiteFooter';
import SiteHeader from '@/layouts/PublicLayout/SiteHeader';
import { useStores } from '@/stores';

interface PublicLayoutProps {
  /** 当前是公开站的哪一块（页头据此标当前项）。 */
  current: PublicArea;
  /** 首页铺细点阵底纹（设计稿 01），其余公开页是素底。 */
  dotted?: boolean;
  children: React.ReactNode;
}

/**
 * 公开页外壳（设计稿 W1，Flow v2）：共用页头 · 页面 · 共用页脚。首页、安装指南、定价、条款、隐私都套它。
 *
 * 身份在浏览器里确认（`useEffect` 只在客户端跑，预渲染与实时 SSR 时不会去打 `/auth/me`）：确认是已登录的，页头、页脚与各处的
 * `EntryLink` 换成去站点列表；同一个响应带回免费内测开关（`AuthStore.freeBeta`，定价页的内测横幅读它）。不放进路由的
 * loader / beforeLoad：那两处在服务端也会执行，而公开页必须是人人共用的访客版（`docs/standards/seo-geo.md`）。
 * 访客的 `/auth/me` 回 200 + `user: null`，不会被送去登录页。
 *
 * 锚点落点（`[&_[id]]:scroll-mt-[73px]`）：页头吸顶、高 73px，不留这段 scroll-margin 的话，跳过去的区块顶部会压在页头底下。
 */
const PublicLayout: React.FC<PublicLayoutProps> = ({ current, dotted, children }) => {
  const { auth } = useStores();
  useEffect(() => {
    void auth.ensureResolved();
  }, [auth]);

  return (
    <div className={Cx.join('flex min-h-screen flex-col [&_[id]]:scroll-mt-[73px]', dotted && 'bg-dot-grid')}>
      <SiteHeader current={current} />
      {children}
      <SiteFooter />
    </div>
  );
};

export default PublicLayout;
