/**
 * 上报的线上格式（snake_case）。
 *
 * 与 `crates/uvmeter-core/src/wire/ingest_event.rs` 的 `IngestEvent` / `ClientSignals` **一一对应**，
 * 边缘按那份 Rust 结构反序列化与校验（site_id 8 位字母数字、事件名与各 ID ≤ 64、URL 为 http(s) 且 ≤ 2048）。
 * 改字段要两边同时改，并照 `QueuedEvent` 的版本规则先发源站。
 */

/** 前端真实性信号：全部是粗粒度布尔值，不采原始值、不做指纹。 */
export interface ClientSignals {
  webdriver: boolean;
  automation_globals: boolean;
  device_mismatch: boolean;
  interacted: boolean;
  honeypot: boolean;
}

/** 单条事件。 */
export interface IngestEvent {
  site_id: string;
  event: string;
  url: string;
  referrer?: string;
  visitor_id: string;
  session_id: string;
  user_id?: string;
  screen_width?: number;
  screen_height?: number;
  lang?: string;
  duration_ms?: number;
  props?: EventProps;
  signals: ClientSignals;
  client_ts: number;
}

/** 自定义事件属性：只收标量，嵌套对象在边缘与库里都不好用。 */
export type EventProps = Record<string, string | number | boolean | null>;
