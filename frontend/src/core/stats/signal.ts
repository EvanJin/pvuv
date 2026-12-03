/** 一个信号在界面上的说法。 */
export interface SignalLook {
  name: string;
  help: string;
}

/**
 * 信号的展示文案（设计稿 04 · Traffic quality · Why flagged，2026-12-03）。
 *
 * 键是后端 `SignalRow.signal`，即 `uvmeter-core` 的 `BotFlags` 位名的小写；位值与参考实现一致、只增不改，所以键也稳定。
 * 这里收了全部已定义的位，包括实时初审还没采集的（UA / Client Hints 不一致、时区不一致、复审信号）——
 * 它们现在不会出现在数据里，但等边缘或复审开始写这些位时，看板不用跟着发版就有文案。
 * 不认识的键（更新的边缘写入的新位）原样显示键名，不丢行。
 */
export class SignalMeta {
  private static readonly LOOKS: Readonly<Record<string, SignalLook>> = {
    webdriver: { name: 'Automated browser', help: 'The browser reported it is driven by a script (WebDriver).' },
    automation_globals: { name: 'Automation leftovers', help: 'Traces that headless tools leave in the page.' },
    honeypot: { name: 'Clicked the hidden link', help: 'Followed a link people can’t see.' },
    sec_fetch_missing: { name: 'Missing browser headers', help: 'No Sec-Fetch headers. Every real browser sends them.' },
    datacenter_asn: { name: 'Data-center network', help: 'Came from a cloud or hosting provider, not a home or mobile connection.' },
    device_mismatch: { name: 'Screen doesn’t add up', help: 'Screen size or touch support doesn’t match the device it claims to be.' },
    ua_client_hints_mismatch: { name: 'Browser story doesn’t match', help: 'The user agent and the browser’s client hints disagree.' },
    timezone_mismatch: { name: 'Time zone doesn’t match', help: 'The browser’s time zone is far from where the connection comes from.' },
    no_interaction_no_leave: { name: 'Never touched the page', help: 'No scroll, click or key, and never left the page normally.' },
    software_webgl: { name: 'No real graphics card', help: 'Graphics drawn in software, as on servers and headless browsers.' },
    mechanical_timing: { name: 'Machine-like timing', help: 'Visits spaced too evenly to be a person.' },
    blocklist_cluster: { name: 'Known bad cluster', help: 'Part of a group of visits already caught elsewhere.' },
    android_no_motion: { name: 'Phone that never moves', help: 'An Android phone with no motion sensor readings at all.' },
    motion_static: { name: 'Perfectly still device', help: 'Motion sensors report no movement, as in an emulator.' },
  };

  static of(signal: string): SignalLook {
    return SignalMeta.LOOKS[signal] ?? { name: signal, help: '' };
  }
}
