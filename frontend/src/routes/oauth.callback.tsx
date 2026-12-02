import { createFileRoute } from '@tanstack/react-router';
import { SiteConfig } from '@/core/site/config';
import OAuthCallback from '@/pages/OAuthCallback';

/** `/oauth/callback`：Google 授权后回到这里（地址必须与 Google 控制台登记、后端校验的逐字一致）。 */
export const Route = createFileRoute('/oauth/callback')({
  ssr: false,
  head: () => ({ meta: [{ title: `Signing in — ${SiteConfig.NAME}` }, { name: 'robots', content: 'noindex' }] }),
  component: OAuthCallback,
});
