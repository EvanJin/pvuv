use axum::Json;
use axum::extract::rejection::{JsonRejection, QueryRejection};
use axum::extract::{FromRequest, FromRequestParts, Query, Request};
use axum::http::request::Parts;
use serde::de::DeserializeOwned;

use crate::http::error::ApiError;

/// JSON 请求体提取器。axum 自带的 `Json` 解析失败时回 4xx 纯文本，不是信封；
/// 这里把失败转成 `ApiError::Invalid`，前端 http-client 才能按 `code` 统一处理。
pub struct ApiJson<T>(pub T);

/// 查询串提取器，理由同 [`ApiJson`]。
pub struct ApiQuery<T>(pub T);

impl<T, S> FromRequest<S> for ApiJson<T>
where
    T: DeserializeOwned,
    S: Send + Sync,
{
    type Rejection = ApiError;

    async fn from_request(req: Request, state: &S) -> Result<Self, Self::Rejection> {
        match Json::<T>::from_request(req, state).await {
            Ok(Json(value)) => Ok(Self(value)),
            Err(rejection) => Err(ApiError::Invalid(Self::describe(&rejection))),
        }
    }
}

impl<T> ApiJson<T> {
    fn describe(rejection: &JsonRejection) -> String {
        format!("invalid request body: {}", rejection.body_text())
    }
}

impl<T, S> FromRequestParts<S> for ApiQuery<T>
where
    T: DeserializeOwned,
    S: Send + Sync,
{
    type Rejection = ApiError;

    async fn from_request_parts(parts: &mut Parts, state: &S) -> Result<Self, Self::Rejection> {
        match Query::<T>::from_request_parts(parts, state).await {
            Ok(Query(value)) => Ok(Self(value)),
            Err(rejection) => Err(ApiError::Invalid(Self::describe(&rejection))),
        }
    }
}

impl<T> ApiQuery<T> {
    fn describe(rejection: &QueryRejection) -> String {
        format!("invalid query: {}", rejection.body_text())
    }
}
