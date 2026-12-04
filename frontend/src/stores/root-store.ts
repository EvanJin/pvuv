import { inject, injectable } from '@uvmeter/ioc';
import { AuthStore } from '@/stores/auth';
import { DashboardStore } from '@/stores/dashboard';
import { SiteSettingsStore } from '@/stores/site-settings';
import { SitesStore } from '@/stores/sites';
import { ThemeStore } from '@/stores/theme';
import { UIStore } from '@/stores/ui';

/**
 * mobx 状态树的根，由 DI 容器装配（照 meme 的 `RootStore`：构造器注入，token 显式传类本身）。
 *
 * 会话级的 store（`auth`、`ui`、`theme`、`sites`）刻意不实现 `dispose`；页面级的（`dashboard`、`siteSettings`）实现，
 * 由页面在卸载时调用。加 store 就是在构造参数里追加一个 `@inject(XxxStore) readonly xxx: XxxStore`。
 */
@injectable()
export class RootStore {
  constructor(
    /** 登录态与当前用户。 */
    @inject(AuthStore) readonly auth: AuthStore,
    /** 全站通知。 */
    @inject(UIStore) readonly ui: UIStore,
    /** 浅色 / 深色。 */
    @inject(ThemeStore) readonly theme: ThemeStore,
    /** 站点列表与新建弹窗（侧栏常驻）。 */
    @inject(SitesStore) readonly sites: SitesStore,
    /** 站点看板（页面级）。 */
    @inject(DashboardStore) readonly dashboard: DashboardStore,
    /** 站点设置页（页面级）。 */
    @inject(SiteSettingsStore) readonly siteSettings: SiteSettingsStore,
  ) {}
}
