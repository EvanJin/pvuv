import { useNavigate } from '@tanstack/react-router';
import { observer } from 'mobx-react';
import { useState } from 'react';
import { Button } from '@/components/Button';
import { Kicker } from '@/components/Card';
import { CodeSnippet } from '@/components/CodeSnippet';
import { Dialog } from '@/components/Dialog';
import { TextAreaField, TextField } from '@/components/Field';
import { Notice } from '@/components/Notice';
import { EmbedSnippet } from '@/core/site/config';
import { useStores } from '@/stores';
import { SiteNameLimit } from '@/stores/sites/domain';

/**
 * 新建站点（设计稿 03c–03g）：一个弹窗两步 —— 1 名称 + 域名 → 2 嵌入代码。
 *
 * - 域名一行一个，子域名自动包含（边缘按「自身或子域名」匹配）；
 * - 域名不合法（后端 400）：就地挂在 Domains 下面（03d）；
 * - 边缘发布失败（后端 50202，库已回滚）：表单顶部的提示条，按钮改成「Try again」（03f）；
 * - 成功：第二步给嵌入代码与「Open dashboard →」（03g）。
 */
const NewSiteDialog = observer(() => {
  const { sites } = useStores();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [domains, setDomains] = useState('');
  const saving = sites.state.of('create').loading;
  const error = sites.createError;
  const created = sites.created;

  const openDashboard = () => {
    if (!created) return;
    sites.closeCreate();
    void navigate({ to: '/sites/$siteId', params: { siteId: created.site_id } });
  };

  if (created) {
    return (
      <Dialog label="03g Created + code" onClose={sites.closeCreate} width={540}>
        <div className="flex flex-col gap-1.5">
          <Kicker>Site added · step 2 of 2</Kicker>
          <h2 className="m-0 font-display text-[22px] font-bold">Paste this into every page</h2>
          <p className="m-0 text-sm leading-relaxed text-muted">
            Put it inside <span className="font-mono text-[13px]">&lt;head&gt;</span>. The first visits show up on the dashboard within a
            minute.
          </p>
        </div>
        <CodeSnippet code={EmbedSnippet.forSite(created.site_id)} />
        <div className="flex justify-end">
          <Button size="cta" onClick={openDashboard}>
            Open dashboard →
          </Button>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog label="03c New site" onClose={sites.closeCreate} width={540} locked={saving}>
      <form
        className="flex flex-col gap-[18px]"
        onSubmit={(event) => {
          event.preventDefault();
          void sites.create(name, domains);
        }}
      >
        <div className="flex flex-col gap-1.5">
          <Kicker>New site · step 1 of 2</Kicker>
          <h2 className="m-0 font-display text-[22px] font-bold">Add a site</h2>
        </div>
        {error?.kind === 'edge' ? (
          <Notice title="Couldn’t publish the site to the edge">
            Nothing was saved, so you can simply try again. If it keeps failing, check the server’s Cloudflare settings.
          </Notice>
        ) : null}
        {error?.kind === 'other' ? <Notice title="Couldn’t add the site">{error.message} Nothing was saved.</Notice> : null}
        <TextField
          label="Site name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Recipe Corner"
          maxLength={SiteNameLimit.MAX}
          required
        />
        <TextAreaField
          label="Domains"
          rows={3}
          value={domains}
          onChange={(event) => setDomains(event.target.value)}
          placeholder="recipes.example"
          error={error?.kind === 'invalid' ? error.message : null}
          hint="One per line. Subdomains are included: example.com also covers www.example.com."
          required
        />
        <div className="flex flex-wrap justify-end gap-2.5">
          <Button kind="ghost" onClick={sites.closeCreate} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" busy={saving}>
            {saving ? 'Adding…' : error?.kind === 'edge' ? 'Try again' : 'Add site →'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
});

export default NewSiteDialog;
