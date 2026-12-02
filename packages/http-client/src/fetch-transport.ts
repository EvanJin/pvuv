import type { TransportRequest, TransportResult } from './domain/request';
import { Transport } from './transport';

/**
 * 纯 `fetch` 的传输,给**服务端渲染 / 构建期预渲染**用(浏览器里仍用 `AxiosTransport`:上传进度要靠 XHR)。
 *
 * 为什么不在服务端也用 axios:axios 的 Node 适配器在 Workers 里没有,换成它的 fetch 适配器又会带上 `cache: 'default'`,
 * workerd 直接拒绝(`Unsupported cache mode`,2026-10-27 frontend 换 TanStack Start 的验证里实测)。服务端只做简单的 GET
 * (公开目录),不需要 axios 的那些能力。
 *
 * 不支持上传进度(`onUploadProgress` 忽略)、不带 cookie(服务端没有访客的登录态,`withCredentials` 无意义)。
 */
export class FetchTransport extends Transport {
  async send(req: TransportRequest): Promise<TransportResult> {
    const res = await fetch(req.url, {
      method: req.method,
      headers: req.headers,
      body: req.body,
      signal: req.signal,
    });
    const contentType = res.headers.get('content-type') ?? undefined;
    if (req.responseType === 'binary') {
      return { status: res.status, text: '', bytes: await res.arrayBuffer(), contentType };
    }
    return { status: res.status, text: await res.text(), contentType };
  }
}
