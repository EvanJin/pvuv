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

/// 登录态响应（`GET /api/auth/me` 与 `POST /api/auth/google`）。会话令牌只在 HttpOnly cookie 里，前端读不到也不需要读。
#[derive(Debug, Clone, Serialize)]
pub struct SessionView {
    /// 当前用户；访客为 null（`/auth/me` 对访客回 200 + null，不回 401 —— 公开页要拿到下面的开关）。
    pub user: Option<User>,
    /// 免费内测开关（`UVMETER_BILLING__FREE_BETA`，取自 `SubscriptionService::free_beta`）。放在这里是因为每个页面
    /// 都会调 `/auth/me`、访客也调：定价页的内测横幅与控制台都读它，前端不另设开关（2026-12-04 产品负责人：
    /// 「把后端配置的开关，通过用户信息接口返回，共用一个逻辑」）。
    pub free_beta: bool,
}

/// 登出响应。
#[derive(Debug, Clone, Serialize)]
pub struct LogoutView {
    pub logged_out: bool,
}
