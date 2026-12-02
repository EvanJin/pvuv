import axios, { type AxiosInstance } from 'axios';
import type { TransportRequest, TransportResult } from './domain/request';

/**
 * 传输层抽象。
 *
 * 只负责「把请求发出去、把状态码与响应文本取回来」:不解析 JSON、不认识响应信封、
 * 不决定超时策略(`signal` 由上层给)。换实现(测试假实现、SSR 侧的 node 适配、
 * 将来换回 fetch)时只需替换本类,`HttpClient` 一行不动。
 *
 * 用抽象类而非 interface:接口编译后不存在,而 DI 容器需要一个运行时存在的值当 token。
 */
export abstract class Transport {
  /**
   * 发送一次请求。
   *
   * @param req - 已完全解析好的请求描述。
   * @returns HTTP 状态码与响应体文本。非 2xx **不应**抛错。
   *
   * 实现**必须**遵守 `req.signal`:signal abort 时要 reject。`HttpClient` 故意不用
   * `Promise.race` 兜底超时(那会留下打不死的悬挂请求),超时保证完全靠传输层
   * honor 这个 signal。忽略它会让 `send` 永久挂起 —— 对 `serial` 请求而言,
   * 这会卡死运行队列的闸门,进而拖住此后所有请求。
   */
  abstract send(req: TransportRequest): Promise<TransportResult>;
}

/**
 * 基于 axios 的默认实现。
 *
 * 三处配置是**这个类能正确工作的前提**,改动前先读懂:
 *
 * 1. **`transformResponse: [(d) => d]`** —— 顶掉 axios 默认的 JSON 解析,拿到原始文本。
 *    解析必须留给 `HttpClient`:它要在「解析失败」与「非 2xx」之间做区分,
 *    而 axios 解析失败时只会把 `data` 留成字符串,信息不如自己 try/catch 明确。
 *    这也是跨环境最稳的做法 —— `responseType: 'text'` 在浏览器(XHR)与 Node
 *    两个适配器下行为并不一致,而 `transformResponse` 两边都吃。
 * 2. **`validateStatus: () => true`** —— 非 2xx 不抛。后端在 4xx/5xx 时**仍可能**回
 *    合法信封(带 code/msg),让 axios 在这里抛错会把服务端已经表达的业务信息丢掉。
 *    HTTP 状态交给 `HttpClient.parse` 与信封一起判。
 * 3. **不设 axios 的 `timeout`** —— 超时统一由上层的 `AbortController` 管。两套超时
 *    并存会产生「axios 报 ECONNABORTED 而本地 timedOut 标志为 false」的错配,
 *    最终把超时误报成 `Network`。让 `Transport` 只认 signal,语义才与抽象契约一致。
 */
export class AxiosTransport extends Transport {
  private readonly instance: AxiosInstance;

  constructor(instance?: AxiosInstance) {
    super();
    this.instance =
      instance ??
      axios.create({
        transformResponse: [(data: unknown) => data],
        validateStatus: () => true,
      });
  }

  async send(req: TransportRequest): Promise<TransportResult> {
    const binary = req.responseType === 'binary';
    const res = await this.instance.request({
      url: req.url,
      method: req.method,
      headers: req.headers,
      data: req.body,
      withCredentials: req.withCredentials,
      signal: req.signal,
      /*
       * 下载走 `arraybuffer`,**不用 `blob`** —— 后者在 axios 的 Node 适配器下不支持,
       * 而这个包前端后端都在用。同时要顶掉上面那个 `transformResponse`:
       * 它会把二进制强转成字符串,内容当场就坏了(非文本字节在转换中丢失)。
       */
      ...(binary ? { responseType: 'arraybuffer' as const, transformResponse: [] } : {}),
      // 只有 `HttpClient.upload()` 会给。axios 在浏览器下用 XHR 才有进度事件,
      // Node 适配器不会触发 —— 契约见 `UploadProgress` 的注释
      onUploadProgress: req.onUploadProgress
        ? (event) => {
            if (event.total) req.onUploadProgress?.(event.loaded / event.total);
          }
        : undefined,
    });

    const contentType = String(res.headers?.['content-type'] ?? '');

    if (binary) {
      const buffer = res.data as ArrayBuffer;
      /*
       * ⚠️ **业务失败时服务端回的仍是信封 JSON**,而我们刚刚把它当二进制读了下来。
       * 这里把它解回文本走原来那条路 —— 于是 `HttpClient.parse` 照常解析出
       * `code` / `message` / `errcode`,调用方不必为「下载」单写一套错误处理。
       */
      if (contentType.includes('application/json')) {
        return { status: res.status, text: new TextDecoder().decode(buffer), contentType };
      }
      return {
        status: res.status,
        text: '',
        bytes: buffer,
        contentType,
        filename: AxiosTransport.filenameOf(String(res.headers?.['content-disposition'] ?? '')),
      };
    }

    // transformResponse 已保证是字符串;做一次兜底是防止调用方传进来的自定义
    // AxiosInstance 覆盖了 transformResponse(那时 data 会是已解析的对象)。
    const text = typeof res.data === 'string' ? res.data : JSON.stringify(res.data ?? '');
    return { status: res.status, text, contentType };
  }

  /**
   * 从 `content-disposition` 里取文件名。取不到给空串,由上层决定兜底。
   *
   * 两种形态都认:`filename="a.zip"` 与 RFC 5987 的 `filename*=UTF-8''a%20b.zip`
   * (非 ASCII 文件名只能用后者)。**`filename*` 优先** —— 两者同时出现时,
   * 按规范它才是权威的那一个,而 `filename` 往往是给老客户端的降级版本。
   */
  private static filenameOf(header: string): string {
    const encoded = header.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
    if (encoded) {
      try {
        return decodeURIComponent(encoded);
      } catch {
        // 服务端编码坏了就当没有,继续看下面那个
      }
    }
    return header.match(/filename="([^"]+)"/i)?.[1] ?? '';
  }
}
