import type { SdkConfig } from './config';
import type { IdentityStore } from './identity';
import type { SignalCollector } from './signals';
import type { Transport } from './transport';
import type { EventProps, IngestEvent } from './wire';

/**
 * 自动采集与事件组装。
 *
 * - **pageview**：启动时一次；SPA 路由变化（pushState / replaceState / popstate）时再一次，地址没变不重复记。
 * - **page_leave**：页面第一次变为隐藏（切标签、锁屏、关页面、跳走）时发一次，带这一页**可见**的累计毫秒数。
 *   只发一次是取舍：手机上 `pagehide` 常常不触发，第一次 hidden 往往就是最后一次机会；回到标签页后的那段时间
 *   不再计入，宁可略少，不让一次浏览拆成几条离开事件把平均停留拉偏。
 * - **outbound_click**：点了指向别的主机的链接。随后通常就跳走了，所以立刻用 beacon 发。
 */
export class Tracker {
  /** 自定义属性上限：键数与字符串长度。超出的截断，不报错。 */
  private static readonly MAX_PROPS = 20;
  private static readonly MAX_PROP_LEN = 200;
  private static readonly MAX_EVENT_LEN = 64;

  private currentUrl = '';
  private visibleSince: number | null = null;
  private visibleTotal = 0;
  private leaveSent = false;

  constructor(
    private readonly config: SdkConfig,
    private readonly identity: IdentityStore,
    private readonly signals: SignalCollector,
    private readonly transport: Transport,
  ) {}

  start(): void {
    this.signals.start();
    this.beginPage();
    document.addEventListener('visibilitychange', () => this.onVisibilityChange());
    window.addEventListener('pagehide', () => this.leave());
    document.addEventListener('click', (event) => this.onClick(event), { capture: true });
    if (this.config.spa) {
      this.watchHistory();
    }
  }

  /** 自定义事件（公开 API `track`）。 */
  track(name: string, props?: EventProps): void {
    const event = name.trim().slice(0, Tracker.MAX_EVENT_LEN);
    if (event === '') {
      return;
    }
    this.send(this.build(event, { props: Tracker.cleanProps(props) }));
  }

  identify(userId: string): void {
    this.identity.setUserId(userId.slice(0, Tracker.MAX_EVENT_LEN));
  }

  reset(): void {
    this.identity.reset();
  }

  /** 新的一页：重置可见计时，记一次 pageview。排除的路径只换地址、不记。 */
  private beginPage(): void {
    this.currentUrl = location.href;
    this.visibleTotal = 0;
    this.visibleSince = document.visibilityState === 'visible' ? Date.now() : null;
    this.leaveSent = false;
    if (this.config.isExcluded(location.pathname)) {
      return;
    }
    this.send(this.build('pageview', {}));
  }

  private onVisibilityChange(): void {
    if (document.visibilityState === 'visible') {
      this.visibleSince = Date.now();
      return;
    }
    this.leave();
  }

  /** 发 page_leave（每页一次）并立刻用 beacon 清空队列。 */
  private leave(): void {
    if (this.visibleSince !== null) {
      this.visibleTotal += Date.now() - this.visibleSince;
      this.visibleSince = null;
    }
    if (!this.leaveSent && !this.config.isExcluded(new URL(this.currentUrl).pathname)) {
      this.leaveSent = true;
      this.send(this.build('page_leave', { duration_ms: this.visibleTotal, url: this.currentUrl }));
    }
    this.transport.flushOnExit();
  }

  private onClick(event: MouseEvent): void {
    const anchor = (event.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
    if (!anchor) {
      return;
    }
    let target: URL;
    try {
      target = new URL(anchor.href, location.href);
    } catch {
      return;
    }
    if (!/^https?:$/.test(target.protocol) || target.hostname === location.hostname) {
      return;
    }
    this.send(this.build('outbound_click', { props: { url: target.href.slice(0, Tracker.MAX_PROP_LEN) } }));
    this.transport.flushOnExit();
  }

  /** SPA：包一层 history 的两个方法并听 popstate；地址真的变了才算换页，先给上一页补 page_leave。 */
  private watchHistory(): void {
    const onRoute = () => {
      if (location.href === this.currentUrl) {
        return;
      }
      this.leave();
      this.beginPage();
    };
    for (const method of ['pushState', 'replaceState'] as const) {
      const original = history[method];
      history[method] = function (this: History, ...args: Parameters<History['pushState']>) {
        const result = original.apply(this, args);
        onRoute();
        return result;
      };
    }
    window.addEventListener('popstate', onRoute);
  }

  private send(event: IngestEvent): void {
    this.transport.enqueue(event);
  }

  private build(event: string, extra: Partial<IngestEvent>): IngestEvent {
    const url = extra.url ?? location.href;
    return {
      site_id: this.config.siteId,
      event,
      url,
      referrer: document.referrer || undefined,
      visitor_id: this.identity.visitorId(),
      session_id: this.identity.sessionId(Tracker.campaignOf(url)),
      user_id: this.identity.userId(),
      screen_width: screen.width,
      screen_height: screen.height,
      lang: navigator.language,
      signals: this.signals.snapshot(),
      client_ts: Date.now(),
      ...extra,
    };
  }

  /** 落地 UTM 组合，用来判断「换了一个投放就开新会话」。没有 UTM 时为空串。 */
  private static campaignOf(url: string): string {
    const params = new URL(url).searchParams;
    return ['utm_source', 'utm_medium', 'utm_campaign']
      .map((key) => params.get(key) ?? '')
      .join('|')
      .replace(/^\|+$/, '');
  }

  /** 只留标量、截断超长字符串与超多键。 */
  private static cleanProps(props?: EventProps): EventProps | undefined {
    if (!props) {
      return undefined;
    }
    const cleaned: EventProps = {};
    for (const [key, value] of Object.entries(props).slice(0, Tracker.MAX_PROPS)) {
      if (value === null || typeof value === 'number' || typeof value === 'boolean') {
        cleaned[key] = value;
      } else if (typeof value === 'string') {
        cleaned[key] = value.slice(0, Tracker.MAX_PROP_LEN);
      }
    }
    return cleaned;
  }
}
