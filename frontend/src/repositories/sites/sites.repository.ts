import { HttpClient, type HttpResponse } from '@uvmeter/http-client';
import { inject, injectable } from '@uvmeter/ioc';
import { BaseRepository } from '@/repositories/base.repository';
import { type Site, SiteDeletedSchema, type SiteInput, SiteListSchema, SiteSchema } from '@/repositories/sites/schema';

/** 站点接口的路径。站点 ID 是 8 位字母数字，不需要转义。 */
class SitesApi {
  static readonly LIST = '/sites';

  static one(siteId: string): string {
    return `/sites/${siteId}`;
  }
}

/** 站点接口调用层。 */
@injectable()
export class SitesRepository extends BaseRepository {
  constructor(@inject(HttpClient) http: HttpClient) {
    super(http);
  }

  list(): Promise<HttpResponse<Site[]>> {
    return this.http.get(SitesApi.LIST, { schema: SiteListSchema });
  }

  get(siteId: string): Promise<HttpResponse<Site>> {
    return this.http.get(SitesApi.one(siteId), { schema: SiteSchema });
  }

  create(input: SiteInput): Promise<HttpResponse<Site>> {
    return this.http.post(SitesApi.LIST, input, { schema: SiteSchema });
  }

  update(siteId: string, input: SiteInput): Promise<HttpResponse<Site>> {
    return this.http.patch(SitesApi.one(siteId), input, { schema: SiteSchema });
  }

  remove(siteId: string) {
    return this.http.delete(SitesApi.one(siteId), { schema: SiteDeletedSchema });
  }
}
