/**
 * 包边界。外部一律从裸包名 `@uvmeter/http-client` 引入,不要走子路径 ——
 * 本包只在 package.json 的 `exports` 里声明了 `"."` 这一个入口。
 *
 * 2026-12-02 从 meme 仓的 `packages/http-client` 原样移植(只改了包名 scope),两仓的前端写法保持一致;
 * 修 bug 时记得两边同步。下面「本仓 backend」在这里指 Rust 后端(`crates/uvmeter-server/src/http/envelope.rs`),
 * 信封契约与 meme 的 TS 后端相同。
 *
 * 移植自 `cashloan_rn/packages/http-client`,三处**刻意的偏离**:
 * 1. **传输层用 axios** 而非 fetch(见 transport.ts 的三条配置说明);
 * 2. **响应信封字段对齐本仓 backend 的 `{ code, data, message }`**,
 *    不是参考实现的 `{ code, msg, result }`;
 * 3. **不带 DI 装饰器**,改用构造函数注入 + 默认值(见 http-client-config.ts
 *    的类注释:本仓有两套 DI,且 frontend 的 `@uvmeter/ioc` 尚未接线)。
 *
 * `request-state.ts`(mobx 的 loading/error 槽位)与 `HttpClient` 同包,
 * 理由见该文件的类注释:它随信封契约一起变化。
 */
export { HttpClient } from './http-client';
export { HttpClientConfig } from './http-client-config';
export { RequestQueue } from './request-queue';
export { RequestState, RequestStateEntry } from './request-state';
export { NoSessionRecovery } from './session-recovery';
export type { SessionRecovery } from './session-recovery';
export { AxiosTransport, Transport } from './transport';
export { FetchTransport } from './fetch-transport';

export { HttpErrorCode } from './domain/response';
export type { HttpOk, HttpResponse } from './domain/response';
export type {
  HttpMethod,
  OutgoingRequest,
  UploadProgress,
  RequestMode,
  RequestOptions,
  ResultSchema,
  SchemaMode,
  TransportRequest,
  TransportResult,
} from './domain/request';
