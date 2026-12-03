import PublicLayout from '@/layouts/PublicLayout';
import Analytics from '@/pages/Home/sections/Analytics';
import Closing from '@/pages/Home/sections/Closing';
import Detection from '@/pages/Home/sections/Detection';
import Faq from '@/pages/Home/sections/Faq';
import Hero from '@/pages/Home/sections/Hero';
import HowItWorks from '@/pages/Home/sections/HowItWorks';
import PricingStrip from '@/pages/Home/sections/PricingStrip';

/**
 * 公开落地页（设计稿 01 Home，Flow v2 2026-12-03）：首屏（唯一的 H1 + 直接回答主词的第一段）· 怎么用 · 识别 · 统计 · 价格栏 · FAQ · 收尾。
 * 页头页脚与身份确认在 `PublicLayout`。构建时预渲染成静态 HTML（访客视角，不发请求）。
 *
 * v2 的变化（产品负责人「配色选 E」「档位价格可以」「不做自托管」）：页头导航换成 Product · Docs · Pricing；
 * 去掉所有「数据在你自己的 Cloudflare 账号和数据库」的说法；FAQ 之前加价格栏。
 */
const Home = () => (
  <PublicLayout current="home" dotted>
    <main id="top" className="flex-auto">
      <Hero />
      <HowItWorks />
      <Detection />
      <Analytics />
      <PricingStrip />
      <Faq />
      <Closing />
    </main>
  </PublicLayout>
);

export default Home;
