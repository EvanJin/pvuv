use crate::http::error::ApiError;

/// 登录域的业务错误（码段 `x01xx`：前三位是 HTTP 语义，后两位是模块内序号）。
///
/// 40301（`ERR_AUTH_EMAIL_NOT_ALLOWED`，邮箱不在允许名单）随允许名单一起于 2026-12-03 去掉，号码作废不复用：
/// 旧版前端可能还缓存着对它的处理，挪给别的错误会显示错的文案。
#[derive(Debug, Clone, Copy)]
pub enum AuthError {
    /// 回调地址不是本站的：防止把授权码换给别的站点。
    InvalidRedirect,
    /// Google 换码失败（授权码过期、已用过、回调地址不一致等）。
    GoogleExchangeFailed,
    /// Google 账号邮箱未验证。
    EmailUnverified,
    /// 服务端没配 Google 凭据。
    GoogleNotConfigured,
    /// 账号已被删除（软删除）：同一个 Google 账号再登录不复活、也不另建新号。
    AccountDeleted,
}

impl From<AuthError> for ApiError {
    fn from(err: AuthError) -> Self {
        match err {
            AuthError::InvalidRedirect => {
                ApiError::business(40001, "ERR_AUTH_REDIRECT_INVALID", "Invalid OAuth redirect address.")
            }
            AuthError::GoogleExchangeFailed => ApiError::business(
                40101,
                "ERR_AUTH_GOOGLE_EXCHANGE",
                "Google sign-in failed. Please try again.",
            ),
            AuthError::EmailUnverified => ApiError::business(
                40102,
                "ERR_AUTH_EMAIL_UNVERIFIED",
                "This Google account's email is not verified.",
            ),
            AuthError::AccountDeleted => {
                ApiError::business(40302, "ERR_AUTH_ACCOUNT_DELETED", "This account has been deleted.")
            }
            AuthError::GoogleNotConfigured => ApiError::business(
                50301,
                "ERR_AUTH_GOOGLE_UNCONFIGURED",
                "Google sign-in is not configured on this server.",
            ),
        }
    }
}
