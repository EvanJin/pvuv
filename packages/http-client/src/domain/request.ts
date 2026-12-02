export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/**
 * 发送模式。
 *
 * `serial` 独占队列闸门,阻塞其后**入队**的所有请求;不等待已经在飞的请求。
 * 典型用法是首个请求做登录态校验/刷新,后续请求必须等它完成才出发。
 */
export type RequestMode = 'parallel' | 'serial';

/** 见 {@link RequestOptions.schemaMode}。 */
export type SchemaMode = 'strict' | 'lenient';

/**
 * `data` 的形状校验器。
 *
 * **刻意只声明最小结构而不依赖 zod**:本包是通用传输层,不该把校验库选型钉死在
 * 依赖表里。zod 的 schema 天然满足这个形状(`safeParse` 返回判别联合),
 * 调用方直接把 zod schema 传进来即可;换别的库只要它也有同形状的 `safeParse`。
 *
 * 与 `packages/framework` 的 `StandardSchema` 是同一套思路(那里给请求校验用,
 * 这里给响应校验用),两处刻意不互相 import —— framework 是 backend 的包,
 * 让一个浏览器侧的包去依赖它只为共享一个 6 行的接口,不划算。
 */
export interface ResultSchema<T> {
  safeParse(
    input: unknown,
  ):
    | { success: true; data: T }
    | { success: false; error: { issues?: ReadonlyArray<{ message?: string; path?: unknown }> } };
}

/**
 * @typeParam T - 信封 `data` 的类型。传了 `schema` 时由它反推,
 *                不传则退化成调用方在 `get<T>()` 上显式给的类型参数。
 */
export interface RequestOptions<T = unknown> {
  /** 默认 `'parallel'`。 */
  mode?: RequestMode;
  /** 编码进 query string,对所有方法生效;值为 `undefined` 的键跳过。 */
  params?: Record<string, string | number | boolean | undefined>;
  /** 与 `HttpClientConfig.buildHeaders()` 合并,同名以此处为准。 */
  headers?: Record<string, string>;
  /**
   * 覆盖 `HttpClientConfig.timeout`,单位 ms。
   *
   * ⚠️ **`0` 与负数表示「立刻超时」,不是「不限时」**(实测:transport 还没返回就
   * 已经被 abort,拿到 `-2 Timeout`)。想放宽就给一个足够大的值,不要传 0。
   * 本客户端不提供「关闭超时」——没有超时的请求一旦卡住,若它是 `serial` 模式
   * 还会连带卡死整个队列的闸门。
   */
  timeout?: number;
  /**
   * 校验 `data` 的形状。给了它,`T` 就由 schema 反推,调用方不必再手写一遍接口。
   *
   * 不给则完全不校验 —— `data` 直接按 `T` 断言下去。校验不通过时的处理见
   * {@link schemaMode}。
   */
  schema?: ResultSchema<T>;
  /**
   * schema 校验不通过时怎么办。默认 `'lenient'`。
   *
   * - `'lenient'`:**保留后端原样的 `data` 继续往下走**,只在控制台留一条告警。
   * - `'strict'`:判成 {@link HttpErrorCode.Parse},`data` 置空。
   *
   * 默认宽松,是因为一个与当前页面无关的字段漂移不该让整页白屏 —— 用户会看到
   * 「解析失败」,而真实情况是数据大体可用。校验因此退化成**契约漂移的探针**:
   * 照常报出「哪个字段、期望什么」,但不阻断。
   *
   * 反过来,当 `data` 会被直接用于金额计算、权限判定这类**错一个字段就出事**的
   * 场景时,显式传 `'strict'` —— 那里宁可整体失败,也不能把不合契约的数据交出去。
   */
  schemaMode?: SchemaMode;
  /**
   * 撞上「会话失效」时是否尝试静默刷新并重放一次。默认 `true`。
   *
   * 只有配了 {@link SessionRecovery} 的 client 才有效果(默认策略什么都不做)。
   *
   * ⚠️ **恢复流程自己发的请求必须传 `false`** —— 否则刷新接口失败时会再次触发恢复,
   * 无限递归。重放出去的那一次也由本包自动置为 `false`,保证最多只重试一次。
   */
  recoverSession?: boolean;
  /**
   * 上传进度(0~1)。**只对 `upload()` 有效**,普通 JSON 请求给了也不会被调。
   * 见 {@link UploadProgress} 关于「不一定会来」的说明。
   */
  onProgress?: UploadProgress;
  /**
   * 期望的响应形态。默认 `'text'`(信封 JSON)。
   *
   * **由 `download()` 设成 `'binary'`,调用方一般不直接给** —— 给了它,成功那一路的
   * `data` 会是 `Blob` 而不是解析出来的对象,`schema` 也就无从校验(二进制没有形状)。
   */
  responseType?: 'text' | 'binary';
}

/**
 * 上传进度回调。`ratio` 在 0~1 之间;**只在浏览器 XHR 路径下有值**,
 * Node 侧的 axios 适配器不产生进度事件,那时它不会被调用 —— 调用方不要依赖它一定会来。
 */
export type UploadProgress = (ratio: number) => void;

/** `Transport` 收到的、已完全解析好的请求描述。 */
export interface TransportRequest {
  url: string;
  method: HttpMethod;
  headers: Record<string, string>;
  /**
   * 请求体。JSON 请求是**已序列化的字符串**;multipart 上传是 `FormData`
   * (由 transport 原样交给底层,边界与 Content-Type 由它自己生成)。配置要求加签时({@link HttpClientConfig.signsRequests}),
   * multipart 先被物化成 `ArrayBuffer`(Content-Type 带上物化时生成的 boundary),签的与发的才是同一份字节。
   * GET/DELETE 及无 body 时为 `undefined`。
   */
  body?: string | FormData | ArrayBuffer;
  /** 上传进度。只有 `upload()` 会给。 */
  onUploadProgress?: UploadProgress;
  /**
   * 跨域时是否带上 cookie。
   *
   * 放在请求描述里而不是让 transport 自己读配置:transport 是可替换的实现,
   * 不该反过来依赖 `HttpClientConfig`。由 `HttpClient` 从配置读出来后一并交给它。
   */
  withCredentials: boolean;
  signal: AbortSignal;
  /**
   * 期望的响应形态。默认 `text`(信封 JSON)。
   *
   * `binary` 用于**下载文件**:那时成功的响应是字节而不是信封。
   * ⚠️ **失败仍然是信封** —— 服务端在业务失败时回 JSON,所以 transport 拿到二进制
   * 响应后要看 content-type:是 JSON 就读成文本走原来那条路,让 `HttpClient` 照常
   * 解析出 `code`/`message`。调用方因此不必为「下载」单写一套错误处理。
   */
  responseType?: 'text' | 'binary';
}

/** `Transport` 的原始返回。不做任何业务解释,交给 `HttpClient` 解析。 */
export interface TransportResult {
  status: number;
  text: string;
  /**
   * 二进制响应体。**只有 `responseType: 'binary'` 且服务端真的回了二进制时才有** ——
   * 业务失败时服务端回的是信封 JSON,那时它为空、内容在 {@link text} 里。
   *
   * 用 `ArrayBuffer` 而不是 `Blob`:axios 的 Node 适配器不支持 `responseType: 'blob'`,
   * 而这个包前端后端都在用。包成 `Blob` 是 `HttpClient` 那一层的事。
   */
  bytes?: ArrayBuffer;
  /** 响应的 content-type(原样)。`HttpClient` 据它判断拿到的是文件还是信封。 */
  contentType?: string;
  /**
   * 服务端建议的文件名(从 `content-disposition` 解析)。只有下载才有。
   *
   * 由传输层解析而不是交给调用方:`content-disposition` 的取值形态有好几种
   * (带引号、`filename*=UTF-8''…` 的 RFC 5987 编码),每个调用点各解一遍必然分叉。
   */
  filename?: string;
}

/**
 * 交给 {@link HttpClientConfig.signatureHeaders} 的、即将发出的请求(2026-11-09 起,接口参数签名用)。
 * 与 `TransportRequest` 的同名字段是**同一份值**:签的就是发的。
 */
export interface OutgoingRequest {
  method: HttpMethod;
  /** 完整地址(基址 + 路径 + 查询串),与 `TransportRequest.url` 相同。 */
  url: string;
  /** 请求体:JSON 的序列化串,或物化后的 multipart 字节;没有请求体为 undefined。 */
  body?: string | ArrayBuffer;
}
