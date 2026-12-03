/**
 * 访客与会话标识。
 *
 * - **visitor_id**：随机 UUID，存一方 cookie（尽量种在主域上，让 `www.` 与 `blog.` 共享）+ localStorage 备份，13 个月。
 * - **session_id**：随机 UUID，存 localStorage（同源各标签页共享）。30 分钟无活动、跨 UTC 自然日、或带着不同的
 *   UTM 来访时开新会话（与参考实现的会话规则一致）。
 * - **user_id**：站长调 `identify()` 才有，存 localStorage；`reset()` 清掉。
 *
 * 存储在隐私模式下可能抛错或不可用：一律吞掉，退回只在内存里的标识（这一页内一致，换页就是新访客），
 * 不让统计脚本的问题变成宿主页面的报错。
 */
export class IdentityStore {
  private static readonly VISITOR_KEY = '_hm_vid';
  private static readonly SESSION_KEY = '_hm_ses';
  private static readonly USER_KEY = '_hm_uid';
  /** 会话空闲上限：30 分钟没有任何事件就算新会话。 */
  private static readonly SESSION_IDLE_MS = 30 * 60 * 1000;
  /** visitor cookie 有效期：13 个月，与常见统计工具一致。 */
  private static readonly VISITOR_MAX_AGE_S = 60 * 60 * 24 * 396;

  private memoryVisitor: string | null = null;
  private memorySession: SessionRecord | null = null;

  visitorId(): string {
    const existing = CookieJar.read(IdentityStore.VISITOR_KEY) ?? SafeStorage.get(IdentityStore.VISITOR_KEY) ?? this.memoryVisitor;
    const id = existing ?? IdGenerator.uuid();
    this.memoryVisitor = id;
    CookieJar.writeOnTopDomain(IdentityStore.VISITOR_KEY, id, IdentityStore.VISITOR_MAX_AGE_S);
    SafeStorage.set(IdentityStore.VISITOR_KEY, id);
    return id;
  }

  /**
   * 取当前会话 ID，必要时开新会话；每次调用都刷新最近活动时间。
   *
   * @param campaign - 本次落地的 UTM 组合（无 UTM 为空串）。空串不会打断会话：站内跳转本来就不带 UTM。
   */
  sessionId(campaign: string): string {
    const now = Date.now();
    const today = new Date(now).toISOString().slice(0, 10);
    const stored = this.readSession();
    const expired =
      !stored ||
      now - stored.last > IdentityStore.SESSION_IDLE_MS ||
      stored.day !== today ||
      (campaign !== '' && campaign !== stored.campaign);
    const record: SessionRecord = expired
      ? { id: IdGenerator.uuid(), last: now, day: today, campaign }
      : { ...stored, last: now };
    this.memorySession = record;
    SafeStorage.set(IdentityStore.SESSION_KEY, JSON.stringify(record));
    return record.id;
  }

  userId(): string | undefined {
    return SafeStorage.get(IdentityStore.USER_KEY) ?? undefined;
  }

  setUserId(userId: string): void {
    SafeStorage.set(IdentityStore.USER_KEY, userId);
  }

  /** 登出时调用：清掉 user_id 并开新会话，visitor 保持（同一台设备仍是同一个访客）。 */
  reset(): void {
    SafeStorage.remove(IdentityStore.USER_KEY);
    SafeStorage.remove(IdentityStore.SESSION_KEY);
    this.memorySession = null;
  }

  private readSession(): SessionRecord | null {
    const raw = SafeStorage.get(IdentityStore.SESSION_KEY);
    if (!raw) {
      return this.memorySession;
    }
    try {
      const parsed = JSON.parse(raw) as SessionRecord;
      return typeof parsed.id === 'string' && typeof parsed.last === 'number' ? parsed : null;
    } catch {
      return null;
    }
  }
}

/** localStorage 里的会话记录。 */
interface SessionRecord {
  id: string;
  last: number;
  day: string;
  campaign: string;
}

/** 随机 ID。老浏览器没有 `crypto.randomUUID` 时用 `getRandomValues` 拼一个 v4 UUID。 */
class IdGenerator {
  static uuid(): string {
    if (typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
}

/** 不会抛错的 localStorage。 */
class SafeStorage {
  static get(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  static set(key: string, value: string): void {
    try {
      localStorage.setItem(key, value);
    } catch {
      // 隐私模式 / 配额满：退回内存标识，见 IdentityStore 的类注释
    }
  }

  static remove(key: string): void {
    try {
      localStorage.removeItem(key);
    } catch {
      // 同上
    }
  }
}

/** 一方 cookie 读写。 */
class CookieJar {
  static read(name: string): string | null {
    const prefix = `${name}=`;
    const hit = document.cookie.split('; ').find((part) => part.startsWith(prefix));
    return hit ? decodeURIComponent(hit.slice(prefix.length)) : null;
  }

  /**
   * 尽量种在可注册的最高一级域名上（`blog.example.com` → `example.com`），让同站各子域共享同一个访客。
   *
   * 不内置公共后缀表（太大，不进 insight.js）：从两段开始往上试，浏览器拒绝公共后缀（`co.uk`）上的 cookie，
   * 写不进去就读不回来，自然会落到下一级。都失败时种在当前主机上。
   */
  static writeOnTopDomain(name: string, value: string, maxAgeSeconds: number): void {
    const base = `${name}=${encodeURIComponent(value)}; path=/; max-age=${maxAgeSeconds}; SameSite=Lax${location.protocol === 'https:' ? '; Secure' : ''}`;
    const labels = location.hostname.split('.');
    for (let take = 2; take <= labels.length; take++) {
      const domain = labels.slice(-take).join('.');
      document.cookie = `${base}; domain=${domain}`;
      if (CookieJar.read(name) === value) {
        return;
      }
    }
    document.cookie = base;
  }
}
