import { createRootRouteWithContext, HeadContent, Outlet, Scripts } from '@tanstack/react-router';
import type React from 'react';
import appCss from '@root/tailwind.css?url';
import { GlobalToast } from '@/components/GlobalToast';
import { EmbedSnippet, SiteConfig } from '@/core/site/config';
import type { RouterContext } from '@/routes/-domain';
import { StoreContext } from '@/stores';

/**
 * 根路由：整页 HTML 外壳与应用最外层（store 上下文 + 全站通知）。
 * 每页都一样的 `<head>`：字符集、视口、主题色（= 页面底色 ground）、图标、全站样式、本站自己的统计脚本（配了才有）。
 * 每页自己的标题与描述由各路由的 `head()` 给。
 */
export const Route = createRootRouteWithContext<RouterContext>()({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { name: 'theme-color', content: SiteConfig.THEME_COLOR },
      { name: 'color-scheme', content: 'dark' },
      { title: SiteConfig.NAME },
    ],
    links: [
      { rel: 'icon', href: '/logo.svg', type: 'image/svg+xml' },
      { rel: 'stylesheet', href: appCss },
    ],
    scripts: EmbedSnippet.selfScripts(),
  }),
  shellComponent: Document,
  component: Root,
});

function Document({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function Root() {
  const { stores } = Route.useRouteContext();
  return (
    <StoreContext.Provider value={stores}>
      <Outlet />
      <GlobalToast />
    </StoreContext.Provider>
  );
}
