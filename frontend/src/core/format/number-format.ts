/** 界面上的数字与时长格式（英文界面，千分位逗号）。 */
export class NumberFormat {
  private static readonly INT = new Intl.NumberFormat('en-US');

  static int(value: number): string {
    return NumberFormat.INT.format(value);
  }

  /** 占比，一位小数；分母为 0 时给 0%。 */
  static percent(part: number, whole: number): string {
    if (whole <= 0) return '0%';
    return `${((part / whole) * 100).toFixed(1)}%`;
  }

  /** 毫秒 → `1m 48s` / `42s`；没有数据时给 em dash。 */
  static duration(ms: number | null): string {
    if (ms === null) return '—';
    const total = Math.round(ms / 1000);
    const minutes = Math.floor(total / 60);
    const seconds = total % 60;
    return minutes > 0 ? `${minutes}m ${seconds}s` : `${seconds}s`;
  }
}

/** 日期格式（统计按 UTC 天聚合，展示也按 UTC，否则跨时区的人会看到错一天的标签）。 */
export class DateFormat {
  private static readonly SHORT = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  private static readonly LONG = new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
  private static readonly ADDED = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

  /** `2026-12-02` → `Dec 2`。 */
  static shortDay(isoDate: string): string {
    return DateFormat.SHORT.format(new Date(`${isoDate}T00:00:00Z`));
  }

  /** `2026-12-02` → `Wed, Dec 2`。 */
  static longDay(isoDate: string): string {
    return DateFormat.LONG.format(new Date(`${isoDate}T00:00:00Z`));
  }

  /** 时间戳 → `Nov 18, 2026`。 */
  static added(timestamp: string): string {
    return DateFormat.ADDED.format(new Date(timestamp));
  }
}
