import { HttpClient } from '@uvmeter/http-client';
import { inject, injectable } from '@uvmeter/ioc';

/**
 * repository 基类：把 `HttpClient` 的注入收在一处（照 meme）。
 *
 * ⚠️ 构造器注入，不是属性注入：inversify v8 的属性注入不接受打包器产出的 legacy 字段描述符。
 * 子类必须把构造参数透传上来（`constructor(@inject(HttpClient) http: HttpClient) { super(http) }`），漏了会拿到 undefined。
 */
@injectable()
export abstract class BaseRepository {
  constructor(@inject(HttpClient) protected readonly http: HttpClient) {}
}
