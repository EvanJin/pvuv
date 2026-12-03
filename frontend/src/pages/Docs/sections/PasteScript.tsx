import { Link } from '@tanstack/react-router';
import { observer } from 'mobx-react';
import { Callout } from '@/components/Callout';
import { CodeSnippet } from '@/components/CodeSnippet';
import { Segmented } from '@/components/Segmented';
import { DocsContent } from '@/pages/Docs/content';
import { DocsSeo } from '@/pages/Docs/seo';
import DocSection from '@/pages/Docs/sections/DocSection';
import type { Site } from '@/repositories/sites/schema';
import { useStores } from '@/stores';

interface PasteScriptProps {
  /** 当前代码里填的站点；访客与还没有站点的人是 `undefined`（显示占位符）。 */
  site: Site | undefined;
  onPick: (siteId: string) => void;
}

/** 三种常见站点各一张小卡（设计稿 06 #paste）。 */
class SetupCards {
  static readonly CARDS: ReadonlyArray<{ title: string; text: React.ReactNode }> = [
    {
      title: 'Any HTML site',
      text: (
        <>
          Paste the tag into the shared header template, or into every page’s <code>&lt;head&gt;</code>.
        </>
      ),
    },
    {
      title: 'WordPress',
      text: (
        <>
          Use a plugin that adds code to the header on every page, or your theme’s <code>header.php</code> (a child theme survives updates).
        </>
      ),
    },
    {
      title: 'React, Vue and other apps',
      text: (
        <>
          Put it in the HTML shell every route shares (<code>index.html</code> or the root layout). Route changes are counted for you.
        </>
      ),
    },
  ];
}

/**
 * 「Where do I paste the script?」（设计稿 06 #paste）：嵌入代码 + 三种站点的放法。
 * 状态：06 访客（YOUR_SITE_ID，琥珀色，提示去登录）· 06a 已登录、有站点（填所选站点的 ID；多于一个站点时出分段切换）·
 * 06b 已登录、还没有站点（主色提示块 + 「Add a site」）。已登录的状态只在浏览器确认身份后出现，预渲染的是访客版。
 *
 * 「Add a site」偏离设计稿：稿里是就地弹出新建站点弹窗，但那个弹窗挂在控制台外壳上（`ConsoleLayout`），公开页没有；
 * 这里先打开它的开关再进 `/sites`，到了控制台弹窗就是开着的，效果一样，不在公开页上再挂一份弹窗。
 */
const PasteScript = observer(({ site, onPick }: PasteScriptProps) => {
  const { auth, sites } = useStores();
  const signedIn = auth.isLoggedIn;
  const siteId = site?.site_id ?? DocsContent.PLACEHOLDER_ID;

  return (
    <DocSection id="paste" title="Where do I paste the script?">
      <p>
        Inside <code>&lt;head&gt;</code>, on every page you want counted. The tag is the same for every page; only the site ID changes
        between sites.
      </p>

      {signedIn && site && sites.sites.length > 1 ? (
        <div className="flex flex-wrap items-center gap-2.5 text-[13px]">
          <span className="text-muted">Showing the code for</span>
          <Segmented
            label="Site"
            options={sites.sites.map((item) => ({ value: item.site_id, label: item.name }))}
            value={site.site_id}
            onPick={onPick}
          />
        </div>
      ) : null}

      {signedIn && sites.loaded && sites.sites.length === 0 ? (
        <Callout>
          <div className="flex flex-wrap items-center justify-between gap-x-3.5 gap-y-2">
            <span className="text-brand-soft">You have no sites yet. Add one to get a site ID, and the code below fills itself in.</span>
            <Link
              to="/sites"
              onClick={sites.openCreate}
              className="inline-flex min-h-9 items-center rounded-input border border-brand px-3 font-semibold text-ink no-underline hover:text-ink"
            >
              Add a site
            </Link>
          </div>
        </Callout>
      ) : null}

      <CodeSnippet
        label="HTML · PASTE IN <HEAD>"
        code={DocsContent.embed(siteId)}
        mark={{ text: siteId, className: site ? 'text-brand-text' : 'text-amber' }}
        copiedMessage={site ? `Copied the code for ${site.name}` : `Copied. Replace ${DocsContent.PLACEHOLDER_ID} before you paste it`}
      />

      {signedIn ? null : (
        <p className="text-sm! leading-relaxed! text-muted">
          Replace <code>{DocsContent.PLACEHOLDER_ID}</code> with the 8-character ID from your site’s{' '}
          <strong className="text-body">Settings &amp; code</strong> page.{' '}
          <Link to="/login" search={{ redirect: DocsSeo.PATH }}>
            Sign in
          </Link>{' '}
          and this page fills it in for you.
        </p>
      )}

      <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-3">
        {SetupCards.CARDS.map((card) => (
          <div key={card.title} className="flex flex-col gap-1.5 rounded-[14px] border border-line bg-surface p-4">
            <h3 className="m-0 text-[15px] font-semibold text-ink">{card.title}</h3>
            <p className="m-0 text-[13px] leading-relaxed">{card.text}</p>
          </div>
        ))}
      </div>
    </DocSection>
  );
});

export default PasteScript;
