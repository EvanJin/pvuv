/**
 * 统一响应信封。
 *
 * 字段名对齐 **本仓 backend 的响应契约**(`{ code, errcode?, data, message }`,见
 * `crates/uvmeter-server/src/http/envelope.rs` 的 `Envelope` 与 `http/error.rs` 的 `ApiError`)——
 * 参考实现 cashloan_rn 用的是 `{ code, msg, result }`,那是另一个网关的约定,
 * 移植时必须换成自家的,否则每个调用点都要做一次字段搬运。
 *
 * 业务码非 0 也走 resolve —— 本客户端**永不 reject**。调用方因此不需要 try/catch,
 * 也不会因为漏写 catch 产生 unhandled rejection。传输层故障同样被映射进这个结构,
 * 见 {@link HttpErrorCode}。
 */
export interface HttpResponse<T> {
  /** 0 表示成功。负数为本客户端造的传输层码,非负为后端业务码。 */
  code: number;
  /**
   * `ERR_<MODULE>_<SCENE>` 形式的字符串业务码,与 {@link code} 一一对应。
   *
   * **只在失败响应上出现**(成功没有「哪一种成功」可分),而且**即使失败也可能没有**:
   * 传输层故障是本客户端自己造的(见 {@link HttpErrorCode}),没有后端码可带。
   * 所以它是可选的 —— 判成败一律看 `code`,`errcode` 只用来把失败说清楚:
   * 展示给用户报障、日志里 grep、需要跨模块辨认时写可读的分支。
   */
  errcode?: string;
  message: string;
  /**
   * `code === 0` 时的形状由是否挂了 `RequestOptions.schema` 决定:
   * 挂了 schema,`data` 是否可以为 `null` 由 schema 本身裁决;没挂 schema 时
   * `HttpClient` 会把 `null`/缺失兜底成 `{}`,保证 `HttpOk<T>.data: T` 非空的承诺成立。
   * `code !== 0` 时恒为 `null`。窄化用 `HttpClient.isOk()`。
   */
  data: T | null;
}

/**
 * `HttpClient.isOk()` 的窄化目标。
 *
 * 单独立一个类型,而不是在 {@link HttpResponse} 上加 `ok: boolean` 判别字段 ——
 * 线上形状要与后端约定的 `{code, data, message}` 完全一致,不掺客户端自造的字段。
 */
export interface HttpOk<T> extends HttpResponse<T> {
  code: 0;
  data: T;
}

/**
 * 传输层失败码。
 *
 * 全部取负值,与后端码(非负,含 0 成功 / 400 校验失败 / 401 未登录 / 400xx 业务)
 * 隔离,两个码空间不会撞车 —— 调用方拿到负码即可断定「请求没能完成」,
 * 而不是「服务端拒绝了请求」。
 */
export enum HttpErrorCode {
  /**
   * 请求直接抛异常:断网、DNS 失败、连接被拒。
   *
   * 也覆盖 `HttpClient.send` 的 `try` 块里请求**构造阶段**的失败,例如
   * `JSON.stringify(body)` 遇到循环引用,或子类 `buildHeaders()` 抛错。
   */
  Network = -1,
  /** 超过 timeout 被 abort。 */
  Timeout = -2,
  /**
   * body 不是合法 JSON、不是对象、缺 `code` 字段,
   * 或传了 `RequestOptions.schema` 而成功信封的 `data` 不合形状。
   */
  Parse = -3,
  /** 非 2xx,且 body 也不是合法信封。 */
  Http = -4,
}
