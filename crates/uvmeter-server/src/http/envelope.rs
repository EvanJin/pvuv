use axum::Json;
use axum::response::{IntoResponse, Response};
use serde::Serialize;

/// 统一响应信封 `{code, errcode?, data, message}`，字段与前端 `@uvmeter/http-client` 的 `HttpResponse` 一一对应。
#[derive(Debug, Serialize)]
pub struct Envelope<T> {
    pub code: i32,
    /// 只在失败时出现。
    #[serde(skip_serializing_if = "Option::is_none")]
    pub errcode: Option<&'static str>,
    pub data: Option<T>,
    pub message: String,
}

impl<T> Envelope<T> {
    pub fn success(data: T) -> Self {
        Self {
            code: 0,
            errcode: None,
            data: Some(data),
            message: "ok".to_owned(),
        }
    }

    pub fn failure(code: i32, errcode: &'static str, message: String) -> Self {
        Self {
            code,
            errcode: Some(errcode),
            data: None,
            message,
        }
    }
}

/// 成功响应。handler 返回 `Result<ApiOk<T>, ApiError>`，两条路都是 HTTP 200 + 信封。
#[derive(Debug)]
pub struct ApiOk<T>(pub T);

impl<T: Serialize> IntoResponse for ApiOk<T> {
    fn into_response(self) -> Response {
        Json(Envelope::success(self.0)).into_response()
    }
}
