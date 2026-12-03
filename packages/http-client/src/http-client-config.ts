import type { OutgoingRequest } from './domain/request';
import type { HttpResponse } from './domain/response';

/**
 * `HttpClient` 的配置基类。
 *
 * 业务侧继承本类、覆盖字段与 {@link buildHeaders} / {@link buildBody},再把实例
 * 交给 `HttpClient` 的构造函数(见 `frontend/src/core/http-client`)。
 *
 * **本包不带任何 DI 装饰器**,这是相对参考实现(cashloan_rn 用 inversify 的
 * `@injectable` + 属性注入)的**刻意偏离**。原因:
 * - 本仓有两套 DI(backend 是 `@uvmeter/framework` 的自研装饰器,frontend 侧是
 *   `@uvmeter/ioc` 的 inversify),把包钉死在其中一套上,另一套就用不了;
 * - `@uvmeter/ioc` 在 frontend 目前**尚未接线**,现在引入会让这个包在容器建好之前
 *   无法使用。
 *
 * 改成普通类 + 构造函数注入(带默认值)后,三种用法都成立:
 * `new HttpClient()`(全默认)、`new HttpClient(new MyConfig())`(常用)、
 * 以及将来 `container.bind(HttpClient).toConstantValue(...)` 绑进 inversify。
 */
export class HttpClientConfig {
  /**
   * 请求基地址,`path` 直接拼在其后(调用方负责带前导 `/`)。
   *
   * 默认空串 = 发相对路径请求。对浏览器而言这就是**同源**,cookie 会自动带上;
   * 前端子类通常覆盖成 `'/api'`(见 frontend/src/core/http-client)。
   */
  readonly baseURL: string = '';

  /** 单请求超时,ms。 */
  readonly timeout: number = 30000;

  /**
   * 跨域请求是否携带 cookie。
   *
   * 默认 `false`:本仓前端与 backend **同源**(浏览器打 `/api`,由 dev proxy /
   * 部署层转发),同源请求本来就会带 cookie,不需要这个开关。只有当哪天前端改成
   * 跨域直连后端时才需要置 true —— 但那时还得后端配 CORS 的
   * `Access-Control-Allow-Credentials`,且 cookie 的 `SameSite=Lax` 也会挡住,
   * 不是改这一个开关就能通(见 CLAUDE.md 的登录态一节)。
   */
  readonly withCredentials: boolean = false;

  /**
   * 构造每次请求的公共头。
   *
   * **在队列闸门放行之后才被调用**,不是在入队时 —— 这样排队中的请求能取到前一个
   * serial 请求(通常是登录态刷新)刚更新的状态。子类覆盖时务必保留这个语义:
   * 只在本方法内读取会变化的状态,不要把结果缓存到字段上。
   *
   * @param _path - 本次请求的路径(`baseURL` 之后的部分,带前导 `/`,不含 query)。
   *   基类不使用它;需要按路径分流(如不同网关段用不同头)的子类用它。
   * @param _bodyStr - 即将作为请求体发送的序列化串(与 `TransportRequest.body`
   *   是**同一个字符串**,由 `HttpClient.send` 序列化一次后两处共用),无 body 的
   *   请求为 `undefined`。基类不使用它;需要按请求体计算头(如加签)的子类用它,
   *   以保证「签的就是发的」,不会因二次序列化产生字节差异。
   * @returns 公共请求头。调用方经 `RequestOptions.headers` 传入的同名 header 覆盖这里。
   */
  buildHeaders(_path: string, _bodyStr?: string): Record<string, string> {
    return { 'Content-Type': 'application/json' };
  }

  /**
   * 把调用方给的业务参数包装成最终要发送的请求体。
   *
   * 基类原样返回,即「调用方传什么就发什么」。存在这个钩子是因为有的网关要求把业务
   * 参数套进固定信封(公共参数 + 业务参数分段),那是**站点契约**而不是 HTTP 传输层
   * 的事,不能写死在 `HttpClient` 里。
   *
   * 只在带 body 的方法(POST/PUT)上调用;GET/DELETE 不会走到这里,因此实现方不必
   * 考虑「给 GET 造出一个 body」的情况。
   *
   * 返回值由 `HttpClient` 序列化**一次**,同一个串同时作为请求体与
   * {@link buildHeaders} 的输入,所以实现方不要在这里自己 stringify。
   *
   * @param body - 调用方传入的业务参数;无 body 的 POST 为 `undefined`。
   * @returns 最终请求体。返回 `undefined` 表示不发送 body。
   */
  buildBody(body?: unknown): unknown {
    return body;
  }

  /**
   * 失败响应交给调用方之前,决定给人看的 `message`。
   *
   * 基类原样返回。存在这个钩子是因为「失败怎么说给用户听」是**站点**的事(界面语言、
   * 措辞),不是传输层的事:本包只保证 `code` / `errcode` 如实,文案由宿主按自己的
   * 语言包决定(frontend 按 `errcode` 查译文,见 frontend/src/core/http-client)。
   * 放在这里而不是散在每个 store 里,是因为 `message` 在各处被直接展示,只有出口处
   * 改写一次才能保证一处不漏。
   *
   * 只对失败响应(`code !== 0`)调用,且在会话恢复之后 —— 恢复判定看的仍是原始响应。
   * 实现方抛异常时本客户端退回原文,保持「任何情况下都不 reject」的承诺。
   *
   * @param response - 失败信封,`code` / `errcode` / `message` 都是原样。
   * @returns 替换后的 `message`。
   */
  presentFailure(response: HttpResponse<unknown>): string {
    return response.message;
  }

  /**
   * 要不要给请求加签(2026-11-09 起,前端 → 后端的接口参数签名)。基类不签。
   *
   * 为 true 时 `HttpClient` 会先把 multipart 的 `FormData` 物化成字节(这样签名覆盖的就是实际发出的请求体),
   * 再调 {@link signatureHeaders}。签名规则本身是站点的事(frontend 用 `@uvmeter/request-signature`),本包不认识。
   */
  get signsRequests(): boolean {
    return false;
  }

  /**
   * 给一次即将发出的请求算签名头。只在 {@link signsRequests} 为 true 时调用,在队列闸门放行之后(同 {@link buildHeaders})。
   * 返回的头**压过**调用方的同名头(签名必须是最后一步)。
   *
   * @param _req - 方法、完整地址与请求体,与交给传输层的是同一份值。
   */
  async signatureHeaders(_req: OutgoingRequest): Promise<Record<string, string>> {
    return {};
  }

  /**
   * 这个响应是不是「签名时间不对,请按服务端时间重签」。是的话 `HttpClient` **重签重发一次**(不递归)。
   * 实现方应在返回 true 之前从响应里记下服务端时间,让重签用上校正后的时刻。基类恒 false。
   */
  shouldResign(_response: HttpResponse<unknown>): boolean {
    return false;
  }
}
