import { Link } from '@tanstack/react-router';
import { observer } from 'mobx-react';
import type React from 'react';
import { useStores } from '@/stores';

interface EntryLinkProps {
  className?: string;
  children: React.ReactNode;
  /** 已登录时换用的文字；不给就与访客同一句（设计稿只有页头的「Sign in」会换成「Open console」）。 */
  signedIn?: React.ReactNode;
}

/**
 * 公开页上「进入产品」的链接（设计稿 W1 / 01 Home 的 `start` / `signIn`）：访客去 `/login`，已登录直接去站点列表 `/sites`。
 *
 * 页头、页脚、首屏、收尾、指南结尾等处都用它，「去哪」只在这里判断一次，各处只管样式与文案。
 * 公开页是预渲染的访客版：身份确认之前按访客画（与预渲染的 HTML 一致，不会水合不一致），
 * `PublicLayout` 在浏览器里确认完身份后这里随之切换。
 */
const EntryLink = observer(({ className, children, signedIn }: EntryLinkProps) => {
  const { auth } = useStores();
  if (!auth.isLoggedIn) {
    return (
      <Link to="/login" className={className}>
        {children}
      </Link>
    );
  }
  return (
    <Link to="/sites" className={className}>
      {signedIn ?? children}
    </Link>
  );
});

export default EntryLink;
