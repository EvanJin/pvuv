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

export const SessionSchema = z.object({ user: UserSchema });
export type Session = z.infer<typeof SessionSchema>;

export const LogoutSchema = z.object({ logged_out: z.boolean() });

/** 登录域的业务码（`crates/uvmeter-server/src/modules/auth/error.rs`）。401 是「没登录」，不是失败。 */
export class AuthErrorCode {
  static readonly NOT_SIGNED_IN = 401;
  static readonly REDIRECT_INVALID = 40001;
  static readonly GOOGLE_EXCHANGE = 40101;
  static readonly EMAIL_UNVERIFIED = 40102;
  static readonly EMAIL_NOT_ALLOWED = 40301;
  static readonly GOOGLE_UNCONFIGURED = 50301;
}
