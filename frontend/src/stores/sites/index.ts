import { HttpClient, RequestState } from '@uvmeter/http-client';
import { inject, injectable } from '@uvmeter/ioc';
import { makeAutoObservable, runInAction } from 'mobx';
import type { Site } from '@/repositories/sites/schema';
import { SitesRepository } from '@/repositories/sites/sites.repository';
import { DomainList, type SiteFormError, SiteFormErrors } from '@/stores/sites/domain';

/**
 * 站点列表 + 新建站点弹窗（设计稿 03 / 03c–03g）。会话级：侧栏常驻地列着站点。
 *
 * 新建弹窗是两步：1 名称 + 域名 → 2 嵌入代码（`created` 有值即第 2 步）。侧栏的「+ New site」和列表页按钮都打开它。
 */
@injectable()
export class SitesStore {
  sites: Site[] = [];
  loaded = false;
  readonly state = new RequestState<'list' | 'create'>();

  createOpen = false;
  created: Site | null = null;
  createError: SiteFormError | null = null;

  constructor(
    @inject(SitesRepository) private readonly repo: SitesRepository,
    @inject(HttpClient) private readonly http: HttpClient,
  ) {
    makeAutoObservable<SitesStore, 'repo' | 'http'>(this, { repo: false, http: false, state: false }, { autoBind: true });
  }

  find(siteId: string): Site | undefined {
    return this.sites.find((site) => site.site_id === siteId);
  }

  async load(): Promise<void> {
    await this.state.run(
      'list',
      () => this.repo.list(),
      (sites) => {
        this.sites = sites;
        this.loaded = true;
      },
    );
  }

  /** 没加载过才加载（侧栏与各页都会调，不重复请求）。 */
  async ensureLoaded(): Promise<void> {
    if (!this.loaded) await this.load();
  }

  openCreate(): void {
    this.createOpen = true;
    this.created = null;
    this.createError = null;
  }

  closeCreate(): void {
    this.createOpen = false;
    this.created = null;
    this.createError = null;
  }

  async create(name: string, domainsText: string): Promise<void> {
    this.createError = null;
    const res = await this.state.run('create', () => this.repo.create({ name, allowed_domains: DomainList.parse(domainsText) }));
    runInAction(() => {
      if (res && this.http.isOk(res)) {
        this.sites.push(res.data);
        this.created = res.data;
        return;
      }
      this.createError = SiteFormErrors.of(res);
    });
  }

  /** 设置页保存成功后换掉列表里的那一项。 */
  replace(site: Site): void {
    this.sites = this.sites.map((item) => (item.site_id === site.site_id ? site : item));
  }

  /** 设置页删除成功后从列表里去掉。 */
  drop(siteId: string): void {
    this.sites = this.sites.filter((item) => item.site_id !== siteId);
  }
}
