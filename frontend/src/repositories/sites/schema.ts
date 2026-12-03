import { z } from 'zod';

/** 站点（snake_case，与 `crates/uvmeter-server/src/modules/site/domain.rs` 一一对应）。 */
export const SiteSchema = z.object({
  site_id: z.string(),
  name: z.string(),
  allowed_domains: z.array(z.string()),
  created_at: z.string(),
});
export type Site = z.infer<typeof SiteSchema>;

export const SiteListSchema = z.array(SiteSchema);
export const SiteDeletedSchema = z.object({ site_id: z.string() });

/** 新建 / 修改站点的请求体。 */
export interface SiteInput {
  name: string;
  allowed_domains: string[];
}

/** 站点域的业务码（`crates/uvmeter-server/src/modules/site/error.rs`），以及通用的参数校验失败 400。 */
export class SiteErrorCode {
  static readonly INVALID = 400;
  static readonly NOT_FOUND = 40402;
  static readonly EDGE_SYNC = 50202;
}
