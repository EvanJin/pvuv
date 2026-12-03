import type {
  HttpMethod,
  RequestOptions,
  TransportRequest,
  TransportResult,
} from './domain/request';
import { HttpErrorCode, type HttpOk, type HttpResponse } from './domain/response';
import { HttpClientConfig } from './http-client-config';
import { RequestQueue } from './request-queue';
import { NoSessionRecovery, type SessionRecovery } from './session-recovery';
import { AxiosTransport, type Transport } from './transport';

/**
 * HTTP 客户端门面。
 *
 * 四个动词方法都走同一条路径:入队 → 闸门放行 → 构造 headers/URL → 发送 → 解析成
 * 统一信封。**任何情况下都不 reject**,传输层故障映射成 {@link HttpErrorCode} 里的
 * 负码。
 *
 * ## 用法
 *
 * ```ts
 * // 直接用(前端已封好实例,见 frontend/src/core/http-client)
 * const res = await http.get('/auth/me', { schema: MeSchema });
 * if (http.isOk(res)) { res.data /* 已窄化成非空 *\/ }
 *
 * // 另一个网关:换一份 config
 * const other = new HttpClient(new OtherGatewayConfig());
 * ```
 *
 * ## 为什么是构造函数注入而不是 DI 装饰器
 *
 * 参考实现(cashloan_rn)用 inversify 的属性注入。本包**刻意不带任何 DI 装饰器**,
 * 理由见 {@link HttpClientConfig} 的类注释(本仓有两套 DI,且 frontend 的
 * `@uvmeter/ioc` 尚未接线)。三个协作者都有默认值,所以既能 `new HttpClient()` 直接用,
 * 也能被任意容器绑定。
 */
export class HttpClient {
  /**
   * @param config - 网关配置。默认是基类(空 baseURL + 30s 超时)。
   * @param transport - 传输实现。默认 axios。
   * @param queue - 运行队列。**默认每个 client 独有一把闸门** —— serial 请求只挡
   *   自己这个 client 的后续请求,不会波及别的网关。要跨 client 共享闸门就显式传同一个。
   */
  constructor(
    readonly config: HttpClientConfig = new HttpClientConfig(),
    private readonly transport: Transport = new AxiosTransport(),
    private readonly queue: RequestQueue = new RequestQueue(),
    private readonly recovery: SessionRecovery = new NoSessionRecovery(),
  ) {}

  /**
   * 正在进行的会话恢复。**单飞闸门**:同一时刻只允许一次 {@link SessionRecovery.recover}。
   *
   * 不能让每个撞上 401 的请求各刷各的 —— 刷新令牌通常是一次性轮换的,并发刷新会
   * 互相把对方换出来的令牌作废,结果是「刷了好几次,最后谁都没登录成」。
   * 首个撞上的请求发起恢复,其余共享这同一个 promise。
   */
  private recovering: Promise<boolean> | null = null;

  /**
   * @param path - 拼在 `config.baseURL` 之后的路径,需带前导 `/`。不支持完整 URL。
   * @param options - 传了 `options.schema` 时 `T` 由 schema 反推,无需再写 `get<T>`
   */
  get<T>(path: string, options?: RequestOptions<T>): Promise<HttpResponse<T>> {
    return this.request<T>('GET', path, undefined, options);
  }

  post<T>(path: string, body?: unknown, options?: RequestOptions<T>): Promise<HttpResponse<T>> {
    return this.request<T>('POST', path, body, options);
  }

  put<T>(path: string, body?: unknown, options?: RequestOptions<T>): Promise<HttpResponse<T>> {
    return this.request<T>('PUT', path, body, options);
  }

  /** 局部更新(只送要改的字段)。与 `put` 同形,只是动词不同。 */
  patch<T>(path: string, body?: unknown, options?: RequestOptions<T>): Promise<HttpResponse<T>> {
    return this.request<T>('PATCH', path, body, options);
  }

  /** DELETE 不接受 body。需要传参用 `options.params`。 */
  delete<T>(path: string, options?: RequestOptions<T>): Promise<HttpResponse<T>> {
    return this.request<T>('DELETE', path, undefined, options);
  }

  /**
   * multipart 上传。`form` 原样交给传输层,**不经过 `buildBody` / `JSON.stringify`**,
   * 也**不带 `Content-Type: application/json`** —— multipart 的 Content-Type 必须由底层
   * 生成(它带一个随机 boundary),调用方或配置层写死一个只会让服务端解析不了。
   *
   * 响应仍按信封解析,与其它方法一致。进度回调走 `options.onProgress`。
   */
  upload<T>(path: string, form: FormData, options?: RequestOptions<T>): Promise<HttpResponse<T>> {
    return this.request<T>('POST', path, form, options);
  }

  /**
   * 下载一个文件。**成功时 `data` 是 `Blob`,失败时仍是标准信封**。
   *
   * ## 为什么要有它,而不是各自去写 `fetch`
   *
   * 下载与别的请求只差「成功那一路是字节不是 JSON」;而基址、鉴权头、语言头、
   * cookie、超时、排队、会话过期自动续期这些**一条都不能少**。绕开本客户端自己写
   * `fetch`,等于把这些逐一手抄一遍,而且抄漏的那几条不会立刻出错 ——
   * 它们在会话过期、跨环境部署时才发作。
   *
   * ## 失败为什么不用单独处理
   *
   * 服务端业务失败时回的是信封 JSON(HTTP 仍 200),传输层看 content-type 把它解回
   * 文本(见 `AxiosTransport.send`),于是这里走的是与其它方法**完全相同**的解析路径。
   * 调用方照常 `res.code !== 0` 分支,不需要认识 content-type 这件事。
   *
   * 成功时 `data` 是 **`File`**(Blob 的子类),`data.name` 就是服务端建议的文件名 ——
   * 调用方不必去碰 `content-disposition`。
   *
   * ⚠️ 它由调用方负责消费与释放(用完 `URL.revokeObjectURL`)。
   */
  download(
    path: string,
    body?: unknown,
    options?: RequestOptions<File>,
  ): Promise<HttpResponse<File>> {
    return this.request<File>('POST', path, body, { ...options, responseType: 'binary' });
  }

  /**
   * 类型守卫:把 `HttpResponse<T>` 窄化成 `data` 非空的 {@link HttpOk}。
   *
   * 信封上没有 `ok` 判别字段(线上形状要与后端约定完全一致),单靠
   * `res.code !== 0` TS 无法窄化 —— 失败分支的 `code` 类型是 `number`,包含 `0`。
   */
  isOk<T>(res: HttpResponse<T>): res is HttpOk<T> {
    return res.code === 0;
  }

  private async request<T>(
    method: HttpMethod,
    path: string,
    body: unknown,
    options: RequestOptions<T> = {},
  ): Promise<HttpResponse<T>> {
    return this.present(await this.requestWithRecovery<T>(method, path, body, options));
  }

  /**
   * 失败响应的 `message` 交给配置层改写(见 {@link HttpClientConfig.presentFailure})。
   *
   * 放在 {@link request} 的出口而不是 `send` 里:会话恢复要看**原始**响应判定,
   * 而重放那一次走的是 `send`,在这里统一处理才不会漏掉、也不会改写两次。
   */
  private present<T>(res: HttpResponse<T>): HttpResponse<T> {
    if (res.code === 0) {
      return res;
    }
    try {
      return { ...res, message: this.config.presentFailure(res) };
    } catch {
      return res;
    }
  }

  private async requestWithRecovery<T>(
    method: HttpMethod,
    path: string,
    body: unknown,
    options: RequestOptions<T>,
  ): Promise<HttpResponse<T>> {
    const mode = options.mode ?? 'parallel';
    const res = await this.queue.run(mode, () =>
      this.sendResigning<T>(method, path, body, options),
    );

    // 会话失效 → 静默刷新 → 重放一次。判定与刷新动作都由 `SessionRecovery` 实现方
    // 提供,本包不认识任何业务码(见 session-recovery.ts)。
    if (options.recoverSession === false || !this.recovery.isSessionExpired(res, path)) {
      return res;
    }
    if (!(await this.recoverOnce())) {
      // 恢复失败:把原本的失效响应原样交还,业务层照常按「未登录」处理。
      return res;
    }
    // 重放**必须**带 `recoverSession: false`:若这一次又是 401(比如刚换到的凭据
    // 立刻被吊销),不再触发第二轮恢复 —— 保证最多重试一次,不会递归。
    return this.queue.run(mode, () =>
      this.sendResigning<T>(method, path, body, { ...options, recoverSession: false }),
    );
  }

  /**
   * 发一次;配置判定「签名时间不对」({@link HttpClientConfig.shouldResign})就重签重发**一次**。
   * 放在队列里面而不是外面:重发那一次与原请求同属一个闸门周期,`serial` 请求不会被别的请求插队。
   */
  private async sendResigning<T>(
    method: HttpMethod,
    path: string,
    body: unknown,
    options: RequestOptions<T>,
  ): Promise<HttpResponse<T>> {
    const res = await this.send<T>(method, path, body, options);
    let resign = false;
    try {
      resign = this.config.shouldResign(res);
    } catch {
      // 实现方的 bug 不该让请求 reject(本客户端承诺不 reject),当作不用重签
    }
    return resign ? this.send<T>(method, path, body, options) : res;
  }

  /**
   * 单飞地跑一次会话恢复。并发调用共享同一个 promise,理由见 {@link recovering}。
   *
   * 实现方抛异常一律当成恢复失败 —— 它的契约是返回布尔,抛出属于实现方的 bug,
   * 不该让业务请求跟着 reject(本客户端对外承诺「任何情况下都不 reject」)。
   */
  private recoverOnce(): Promise<boolean> {
    if (!this.recovering) {
      this.recovering = this.recovery
        .recover()
        .catch(() => false)
        .finally(() => {
          this.recovering = null;
        });
    }
    return this.recovering;
  }

  private async send<T>(
    method: HttpMethod,
    path: string,
    body: unknown,
    options: RequestOptions<T>,
  ): Promise<HttpResponse<T>> {
    const timeout = options.timeout ?? this.config.timeout;
    const controller = new AbortController();
    // 区分「超时导致的 abort」与其它异常:abort 在各传输实现里表现不一
    // (axios 抛 CanceledError、fetch 抛 AbortError),靠 error 的 name/message
    // 判断不可靠,用本地标志。
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeout);

    // 在 try 之外声明:**解析必须放在 try/catch 之外**。放进去的话,schema 自身抛出的
    // 异常(调用方传了个有 bug 的 schema)会被下面的 catch 吞成 `-1 Network`,
    // 而它明明是解析失败。已实测:实得 -1,期望 -3。
    let transportResult: TransportResult;

    try {
      // 只有带 body 的方法才过 buildBody:GET/DELETE 一旦被塞进 body,部分服务端直接拒。
      // 反过来,无 body 的 POST 仍要过 —— 有的网关要求即使没有业务参数也发出完整信封。
      // 带 body 的动词。⚠️ 加新动词时这里要跟上 —— 漏了 PATCH 时请求照常发出、
      // 状态也是 200,只是 body 为空,服务端校验回一句「Required」,很难一眼看出根因(实测)
      const hasBody = method === 'POST' || method === 'PUT' || method === 'PATCH';
      // multipart 不进 buildBody / stringify,原样透传(见 `upload()` 的注释)
      const isMultipart = typeof FormData !== 'undefined' && body instanceof FormData;
      const payload = hasBody && !isMultipart ? this.config.buildBody(body) : undefined;
      // 序列化只做一次:bodyStr 同时充当请求体与 buildHeaders 的输入,
      // 两处若各自 stringify,键序或空白的任何差异都会让按 body 计算的头(如签名)对不上。
      const bodyStr = payload === undefined ? undefined : JSON.stringify(payload);
      // buildHeaders() 在此刻才调用 —— 闸门已放行,能取到最新状态。
      // 把它提前到入队时会让排队请求带着旧状态出发。
      const headers: Record<string, string> = {
        ...this.config.buildHeaders(path, bodyStr),
        ...options.headers,
      };
      if (isMultipart) {
        // 必须删掉配置层给的 application/json:multipart 的 Content-Type 带 boundary,
        // 只能由底层按实际 body 生成。留着会让服务端拿到一个没有 boundary 的头
        for (const key of Object.keys(headers)) {
          if (key.toLowerCase() === 'content-type') delete headers[key];
        }
      }
      const url = this.buildUrl(path, options.params);
      let sendBody: string | FormData | ArrayBuffer | undefined = isMultipart
        ? (body as FormData)
        : bodyStr;
      if (this.config.signsRequests) {
        if (sendBody instanceof FormData) {
          // multipart 的字节(含 boundary)平时由底层生成、我们看不到;要签就先在这里物化,签的与发的才是同一份。
          // `Response` 物化 FormData 浏览器、Bun、workerd 都支持;Content-Type 换成物化时生成的那个 boundary
          // ⚠️ 先取 Content-Type 再读字节:Bun 读完请求体后 `headers.get('content-type')` 回 null(2026-11-09 实测,
          // 浏览器两种顺序都行),boundary 丢了服务端就解不开 multipart(回 40152)
          const packed = new Response(sendBody);
          headers['Content-Type'] = packed.headers.get('content-type') ?? '';
          sendBody = await packed.arrayBuffer();
        }
        Object.assign(headers, await this.config.signatureHeaders({ method, url, body: sendBody }));
      }
      const req: TransportRequest = {
        url,
        method,
        headers,
        body: sendBody,
        onUploadProgress: isMultipart ? options.onProgress : undefined,
        withCredentials: this.config.withCredentials,
        signal: controller.signal,
        responseType: options.responseType,
      };
      transportResult = await this.transport.send(req);
    } catch (error) {
      if (timedOut) {
        return this.toFailure(
          HttpErrorCode.Timeout,
          `${path} — request timed out after ${timeout}ms`,
        );
      }
      // 带上 path:只给 `socket hang up` 这类底层文案,排查时看不出是哪个请求挂了。
      return this.toFailure(
        HttpErrorCode.Network,
        `${path} — ${error instanceof Error ? error.message : String(error)}`,
      );
    } finally {
      // 请求已结束,定时器必须清掉,否则最长会多留 timeout 时长的悬挂回调。
      clearTimeout(timer);
    }

    /*
     * 拿到了二进制 = 服务端真的回了文件(业务失败时它回的是信封 JSON,传输层已经
     * 把那种情况解回文本,见 `AxiosTransport.send`)。所以这里直接成功返回,
     * 不走信封解析 —— 那条路会把字节当 JSON 去 parse。
     */
    if (transportResult.bytes) {
      /*
       * 用 `File` 而不是 `Blob`:它是 Blob 的子类,**多带一个 `name`** ——
       * 服务端建议的文件名因此能跟着数据一起交出去,调用方不必再去碰响应头
       * (`HttpResponse` 里本来也没有放头的地方)。浏览器、Node 20+ 与 Bun 都有它。
       */
      const type = transportResult.contentType || 'application/octet-stream';
      const file = new File([transportResult.bytes], transportResult.filename || 'download', {
        type,
      });
      return { code: 0, message: 'ok', data: file as T };
    }

    return this.parse<T>(transportResult.status, transportResult.text, path, options);
  }

  private buildUrl(path: string, params: RequestOptions['params']): string {
    const url = `${this.config.baseURL}${path}`;
    if (!params) {
      return url;
    }
    const query = Object.keys(params)
      .filter((key) => params[key] !== undefined)
      .map((key) => `${encodeURIComponent(key)}=${encodeURIComponent(String(params[key]))}`)
      .join('&');
    if (!query) {
      return url;
    }
    // `path` 自带 query 时用 `&` 续接,不能无脑加 `?` —— 否则
    // `/search?tab=all` + `{page:2}` 会拼成 `/search?tab=all?page=2`,
    // 第二个 `?` 之后的整段会被服务端当成第一个参数值的一部分。已实测踩过。
    return `${url}${url.includes('?') ? '&' : '?'}${query}`;
  }

  private parse<T>(
    status: number,
    text: string,
    path: string,
    options: RequestOptions<T>,
  ): HttpResponse<T> {
    const envelope = this.tryParseEnvelope<T>(text);

    // 服务端明确表了态就以它为准,哪怕 HTTP 状态是 4xx/5xx —— 用传输层的码盖掉
    // 会丢掉后端已经给出的业务 code/message。
    // (本仓 backend 的业务响应恒 200,但部署层/网关的错误页仍可能是 4xx/5xx。)
    if (envelope) {
      return this.checkData(envelope, path, options);
    }
    if (status < 200 || status >= 300) {
      return this.toFailure(HttpErrorCode.Http, `${path} — HTTP ${status}`);
    }
    // **空响应体是成功,不是解析失败。** 204 No Content、以及「200 但 body 为空」
    // 都是合法的「操作成功、没有数据要回」——把它判成 `-3 Parse` 会让用户看到
    // 「解析失败」,而实际上请求完全正常。已实测踩过。
    // 合成一个 code=0 的空信封交给 checkData,由它按有没有挂 schema 决定
    // `data` 兜底成 `{}` 还是交给 schema 裁决,与正常路径保持一致。
    if (text.trim() === '') {
      return this.checkData({ code: 0, message: '', data: null }, path, options);
    }
    // 带上 body 片段:没有它,线上遇到网关塞回来的 HTML 错误页时,
    // 只能看到「Malformed response」,排查只能靠抓包。
    return this.toFailure(
      HttpErrorCode.Parse,
      `${path} — malformed response body: ${HttpClient.snippet(text)}`,
    );
  }

  /** 截断响应体用于错误信息。长度够看出「是 HTML 还是别的东西」,又不至于刷屏。 */
  private static snippet(text: string): string {
    const MAX = 200;
    const flat = text.replace(/\s+/g, ' ').trim();
    return flat.length > MAX ? `${flat.slice(0, MAX)}…` : flat;
  }

  /**
   * 校验/兜底成功信封的 `data`。
   *
   * 只处理成功分支:失败信封的 `data` 恒为 `null`,拿它去比对业务结构没有意义,
   * 还会把后端明确给出的错误码替换成解析失败,反而丢信息。
   *
   * 有 schema 时,原始 `data`(包括 `null`)整个交给 schema 裁决 —— 后端合法回
   * `{"code":0,"data":null}` 且 schema 写成 `.nullable()` 时,这里必须放行 `null`,
   * 不能像「没有 schema」那样强行补 `{}`:`{}` 会让本该合法的 `null` 过不了
   * `.nullable()` 校验,被误判成 `-3 Parse`(用户看到「解析失败」而不是「暂无数据」)。
   *
   * 没有 schema 时才补 `{}` 默认值:这条路径上没有任何东西能替
   * `HttpOk<T>.data: T`(非空)的类型承诺兜底 —— `isOk()` 只看 `code === 0`
   * 就把 `res` 窄化成 `HttpOk<T>`,若这里放行 `null`,调用方 `res.data.foo`
   * 会被 TS 放行、运行时却直接 TypeError。
   */
  private checkData<T>(
    envelope: HttpResponse<T>,
    path: string,
    options: RequestOptions<T>,
  ): HttpResponse<T> {
    if (envelope.code !== 0) {
      return envelope;
    }
    const { schema } = options;
    if (!schema) {
      return this.withDataFallback(envelope);
    }

    // schema 是**调用方传进来的回调**,不可信:它自己抛异常(实现有 bug、
    // 或传了个形状不对的对象)不能把异常漏出去 —— 本客户端对外承诺永不 reject。
    // 就地兜住并归类成 Parse:它确实是「校验没能完成」,不是网络问题。
    let parsed: ReturnType<typeof schema.safeParse>;
    try {
      parsed = schema.safeParse(envelope.data);
    } catch (error) {
      return this.toFailure(
        HttpErrorCode.Parse,
        `${path} — schema threw: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    if (parsed.success) {
      return envelope;
    }

    // 「哪个字段、期望什么」是排查后端契约漂移的唯一线索 —— 宽松模式下它甚至是
    // 本次校验的唯一产出,所以务必把 issue 的原文带出来,不要只说「校验失败」。
    const detail = parsed.error.issues?.[0]?.message ?? 'schema mismatch';
    if (options.schemaMode === 'strict') {
      return this.toFailure(HttpErrorCode.Parse, `${path} — ${detail}`);
    }
    // 宽松模式:告警 + 原样放行。走的是与「没挂 schema」相同的兜底,因为此刻我们
    // 对 data 的形状同样没有保证。
    console.warn(`[HttpClient] schema mismatch: ${path} — ${detail}`);
    return this.withDataFallback(envelope);
  }

  /**
   * 把 `code === 0` 却没有 `data` 的信封补成 `{}`。
   *
   * 只在**没有 schema 兜底**的两条路径上用(没挂 schema、以及宽松模式下校验失败)。
   * 理由见 {@link checkData} 的 JSDoc:`HttpOk<T>.data` 承诺非空。
   */
  private withDataFallback<T>(envelope: HttpResponse<T>): HttpResponse<T> {
    if (envelope.data === null) {
      return { ...envelope, data: {} as T };
    }
    return envelope;
  }

  /** body 能解析成信封则返回它,否则返回 `null`(交由调用方决定降级成哪个码)。 */
  private tryParseEnvelope<T>(text: string): HttpResponse<T> | null {
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      return null;
    }

    // 只硬性要求 `code` 是数字:它缺了就无从判断成败。`message` / `data` 刻意不做
    // 强校验 —— 「后端把 message 回成数字」这种小瑕疵不该让整单请求作废,它们下面
    // 都有兜底。`data` 的结构由调用方按接口自带 schema 去校验,见 RequestOptions.schema。
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      return null;
    }
    const obj = raw as Partial<HttpResponse<T>>;
    if (typeof obj.code !== 'number') {
      return null;
    }

    // 这里只做「缺字段」到 `HttpResponse.data: T | null` 的形状对齐(undefined 折成
    // null),不判断 null 是否合法 —— 是否要给 code === 0 却缺 data 的信封补 {} 默认值,
    // 取决于调用方有没有挂 schema,那要到 checkData 才知道。
    return {
      code: obj.code,
      // 只在确实是字符串时透传:后端成功响应里根本没这个键,失败响应才有
      // (见 framework 的 BaseHandler.fail)。收到别的类型宁可当没有
      ...(typeof obj.errcode === 'string' ? { errcode: obj.errcode } : {}),
      message: typeof obj.message === 'string' ? obj.message : '',
      data: obj.data ?? null,
    };
  }

  /**
   * 传输层故障造出来的失败信封。
   *
   * **不带 `errcode`** —— 这类失败没走到后端,没有业务码可言。硬编一个客户端自造的
   * 字符串只会让调用方以为它跟后端的 `ERR_*` 是同一套东西。判别这类失败看 `code` 是
   * 负数(见 `HttpErrorCode`)。
   */
  private toFailure<T>(code: number, message: string): HttpResponse<T> {
    return { code, message, data: null };
  }
}
