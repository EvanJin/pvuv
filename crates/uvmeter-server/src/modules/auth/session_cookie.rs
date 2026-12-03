use axum_extra::extract::CookieJar;
use cookie::time::Duration;
use cookie::{Cookie, CookieBuilder, SameSite};

/// 会话 cookie 的读写规则。
///
/// - `HttpOnly`：前端 JS 读不到，XSS 偷不走；
/// - `SameSite=Lax` 且不设 Domain：只在控制台这个源上生效。前提是前端经同源 `/api` 访问后端
///   （生产由前端 Worker 转发，dev 由 Vite 代理），跨域直连会因为不带 cookie 表现为「登录了又像没登录」；
/// - `Secure` 由配置决定：本地 http 开发必须关掉，否则浏览器不存。
#[derive(Debug, Clone)]
pub struct SessionCookie {
    secure: bool,
    max_age_days: i64,
}

impl SessionCookie {
    pub const NAME: &'static str = "uvmeter_session";

    pub fn new(secure: bool, max_age_days: i64) -> Self {
        Self { secure, max_age_days }
    }

    pub fn issue(&self, token: String) -> Cookie<'static> {
        self.base(token).max_age(Duration::days(self.max_age_days)).build()
    }

    /// 清除用的 cookie：属性必须与下发时一致（同 path），浏览器才会删掉原来那个。
    pub fn cleared(&self) -> Cookie<'static> {
        self.base(String::new()).max_age(Duration::ZERO).build()
    }

    pub fn read(jar: &CookieJar) -> Option<String> {
        jar.get(Self::NAME)
            .map(|cookie| cookie.value().to_owned())
            .filter(|value| !value.is_empty())
    }

    fn base(&self, value: String) -> CookieBuilder<'static> {
        Cookie::build((Self::NAME, value))
            .http_only(true)
            .secure(self.secure)
            .same_site(SameSite::Lax)
            .path("/")
    }
}
