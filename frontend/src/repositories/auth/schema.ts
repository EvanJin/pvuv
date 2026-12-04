import { z } from 'zod';

/**
 * auth 接口的响应形状（snake_case，与 `crates/uvmeter-server/src/modules/auth/domain.rs` 一一对应）。
 */
export const UserSchema = z.object({
  user_id: z.string(),
  email: z.string(),
  name: z.string().nullable(),
  avatar_url: z.string().nullable(),
});
export type User = z.infer<typeof UserSchema>;

/**
 * 登录态（`/auth/me` 与 `/auth/google`）。`user` 为 null = 访客（2026-12-04 起 `/auth/me` 对访客回 200 + null，不再回 401）；
 * `free_beta` 是后端的免费内测开关 `UVMETER_BILLING__FREE_BETA`，前端只从这里读，没有自己的开关。
 */
export const SessionSchema = z.object({ user: UserSchema.nullable(), free_beta: z.boolean() });
export type Session = z.infer<typeof SessionSchema>;

export const LogoutSchema = z.object({ logged_out: z.boolean() });

/** 登录域的业务码（`crates/uvmeter-server/src/modules/auth/error.rs`）。401 是「没登录」（要登录的接口回它），不是失败。 */
export class AuthErrorCode {
  static readonly NOT_SIGNED_IN = 401;
  static readonly REDIRECT_INVALID = 40001;
  static readonly GOOGLE_EXCHANGE = 40101;
  static readonly EMAIL_UNVERIFIED = 40102;
  static readonly GOOGLE_UNCONFIGURED = 50301;
}
