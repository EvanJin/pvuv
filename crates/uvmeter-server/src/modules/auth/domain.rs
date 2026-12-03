use serde::{Deserialize, Serialize};
use uvmeter_infra::snowflake::SnowflakeId;

/// 控制台账号（线上字段 snake_case）。
#[derive(Debug, Clone, Serialize)]
pub struct User {
    /// `t_users.id`（雪花 ID），接口上是字符串：超过 2^53，JS Number 装不下。
    pub user_id: SnowflakeId,
    pub email: String,
    pub name: Option<String>,
    pub avatar_url: Option<String>,
}

/// `POST /api/auth/google` 请求体。
#[derive(Debug, Clone, Deserialize)]
pub struct GoogleLoginRequest {
    /// Google 回调带回的授权码。
    pub code: String,
    /// 发起授权时用的回调地址：换码时必须逐字一致，所以由前端原样回传。
    pub redirect_uri: String,
}

/// 登录态响应：只回用户，会话令牌只在 HttpOnly cookie 里，前端读不到也不需要读。
#[derive(Debug, Clone, Serialize)]
pub struct SessionView {
    pub user: User,
}

/// 登出响应。
#[derive(Debug, Clone, Serialize)]
pub struct LogoutView {
    pub logged_out: bool,
}
