import type { HttpResponse } from './domain/response';

/**
 * 会话失效时的恢复策略 —— 「静默刷新」的**通用扩展点**。
 *
 * 本包是通用传输层,**不认识任何业务语义**:哪个业务码代表「登录态过期」、
 * 拿什么去换新凭据、换的接口在哪,全由实现方回答。包里只负责在收到实现方
 * 认定的「会话失效」时,调一次 {@link recover},成功则**重放原请求一次**。
 *
 * 与「在调用点各自处理 401」相比,收在传输层的理由是:失效是**横切**的,
 * 任何一个业务请求都可能撞上;散在调用点会变成每个 store 都写一遍
 * 「先判 401、再刷新、再重试」,且并发时各刷各的。
 *
 * ## 实现方必须注意的两件事
 *
 * 1. **别让恢复请求自己触发恢复。** {@link recover} 内部发的请求要带
 *    `options.recoverSession = false`,或让 {@link isSessionExpired} 对该路径返回
 *    false —— 否则刷新失败时会自己触发自己,无限递归。
 * 2. **并发由本包保证单飞**(同一时刻只会有一次 {@link recover} 在跑,其余撞上
 *    401 的请求共享同一个 promise),实现方不需要自己加锁。这一点很重要:
 *    刷新令牌通常是**一次性轮换**的,并发刷新会互相把对方换出来的令牌作废。
 */
export interface SessionRecovery {
  /**
   * 这个响应是不是「会话失效」?
   *
   * @param res - 已解析成信封的响应。注意本仓 backend **HTTP 恒 200**,
   *   失效体现在信封的 `code` 上,不是 HTTP 状态码。
   * @param path - 请求路径(不含 baseURL),用来排除那些「401 属于正常结果」
   *   或「刷新接口自身」的路径。
   */
  isSessionExpired(res: HttpResponse<unknown>, path: string): boolean;

  /**
   * 尝试恢复会话(通常是拿刷新令牌换一对新的)。
   *
   * @returns 是否恢复成功。true 时调用方会重放原请求一次;false 时把原本的
   *   失效响应原样交还给业务层。**不要抛异常** —— 抛了会被当成恢复失败处理。
   */
  recover(): Promise<boolean>;
}

/**
 * 默认策略:什么都不做。
 *
 * 没有显式提供 {@link SessionRecovery} 的 client(以及不需要登录态的网关)
 * 用它,行为与接入本机制之前完全一致。
 */
export class NoSessionRecovery implements SessionRecovery {
  isSessionExpired(): boolean {
    return false;
  }

  async recover(): Promise<boolean> {
    return false;
  }
}
