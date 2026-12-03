import { HttpClient, RequestState } from '@uvmeter/http-client';
import { inject, injectable } from '@uvmeter/ioc';
import { makeAutoObservable, runInAction } from 'mobx';
import type { Site } from '@/repositories/sites/schema';
import { SitesRepository } from '@/repositories/sites/sites.repository';
import { SitesStore } from '@/stores/sites';
import { DomainList, type SiteFormError, SiteFormErrors } from '@/stores/sites/domain';
import { UIStore } from '@/stores/ui';

/**
 * 站点设置页（设计稿 05 / 05a–05e）：改名称与域名、删除站点。页面级，有 `dispose`（离开页面清掉表单错误与弹窗）。
 *
 * 保存与删除的成败都由后端保证与边缘 KV 一致：同步失败时库也回滚（`SiteService`），所以这里失败就是「什么都没变」。
 */
@injectable()
export class SiteSettingsStore {
  readonly state = new RequestState<'save' | 'remove'>();
  error: SiteFormError | null = null;
  confirmOpen = false;

  constructor(
    @inject(SitesRepository) private readonly repo: SitesRepository,
    @inject(HttpClient) private readonly http: HttpClient,
    @inject(SitesStore) private readonly sites: SitesStore,
    @inject(UIStore) private readonly ui: UIStore,
  ) {
    makeAutoObservable<SiteSettingsStore, 'repo' | 'http' | 'sites' | 'ui'>(
      this,
      { repo: false, http: false, sites: false, ui: false, state: false },
      { autoBind: true },
    );
  }

  async save(site: Site, name: string, domainsText: string): Promise<void> {
    this.error = null;
    const res = await this.state.run('save', () =>
      this.repo.update(site.site_id, { name, allowed_domains: DomainList.parse(domainsText) }),
    );
    if (res && this.http.isOk(res)) {
      this.sites.replace(res.data);
      this.ui.toast('Saved. Live on every edge location within a minute');
      return;
    }
    runInAction(() => {
      this.error = SiteFormErrors.of(res);
    });
  }

  askDelete(): void {
    this.confirmOpen = true;
  }

  cancelDelete(): void {
    this.confirmOpen = false;
  }

  /** 删除。成功返回 true，由页面跳回站点列表；失败把原因放进 `error`、关掉确认框。 */
  async remove(site: Site): Promise<boolean> {
    const res = await this.state.run('remove', () => this.repo.remove(site.site_id));
    if (res && this.http.isOk(res)) {
      this.sites.drop(site.site_id);
      runInAction(() => {
        this.confirmOpen = false;
      });
      this.ui.toast('Site deleted. Collection stops within a minute');
      return true;
    }
    runInAction(() => {
      this.confirmOpen = false;
      this.error = SiteFormErrors.of(res);
    });
    return false;
  }

  dispose(): void {
    this.error = null;
    this.confirmOpen = false;
    this.state.reset();
  }
}
