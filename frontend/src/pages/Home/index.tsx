import { useEffect } from 'react';
import Analytics from '@/pages/Home/sections/Analytics';
import Closing from '@/pages/Home/sections/Closing';
import Detection from '@/pages/Home/sections/Detection';
import Faq from '@/pages/Home/sections/Faq';
import Hero from '@/pages/Home/sections/Hero';
import HowItWorks from '@/pages/Home/sections/HowItWorks';
import SiteFooter from '@/pages/Home/sections/SiteFooter';
import SiteHeader from '@/pages/Home/sections/SiteHeader';
import { useStores } from '@/stores';

/**
 * 公开落地页（设计稿 01 Home）：页头 · 首屏（唯一的 H1 + 直接回答主词的第一段）· 怎么用 · 识别 · 统计 · FAQ · 收尾 · 页脚。
 * 构建时预渲染成静态 HTML（访客视角，不发请求）。
 *
 * 身份在浏览器里确认（`useEffect` 只在客户端跑，预渲染时不会去打 `/auth/me`）：确认是已登录的，页头与各处的开始按钮
 * 换成去站点列表（`EntryLink`）。不放进路由的 loader / beforeLoad：那两处预渲染时也会执行。
 * 访客的 `/auth/me` 回 401 是「本来就没登录」，不算会话失效，不会被送去登录页（`SessionExpiry.EXEMPT`）。
 *
 * 锚点落点（`[&_[id]]:scroll-mt-[73px]`）：页头吸顶，高 73px（上下 14px 内边距 + 44px 按钮 + 1px 底边），
 * 不留这段 scroll-margin 的话，点导航滚过去的区块顶部会压在页头底下。改了 SiteHeader 的高度要同步这里。
 */
const Home = () => {
  const { auth } = useStores();
  useEffect(() => {
    void auth.ensureResolved();
  }, [auth]);

  return (
    <div className="bg-dot-grid flex min-h-screen flex-col [&_[id]]:scroll-mt-[73px]">
      <SiteHeader />
      <main id="top" className="flex-auto">
        <Hero />
        <HowItWorks />
        <Detection />
        <Analytics />
        <Faq />
        <Closing />
      </main>
      <SiteFooter />
    </div>
  );
};

export default Home;
