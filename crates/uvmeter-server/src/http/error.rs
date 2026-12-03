use axum::Json;
use axum::response::{IntoResponse, Response};
use thiserror::Error;
use tracing::error;

use crate::http::envelope::Envelope;

/// API 错误。HTTP 状态恒 200，失败信息放在信封的 `code` / `errcode` / `message` 里（与前端 http-client 的契约一致）。
///
/// 码空间：0 成功；400 参数校验失败；401 未登录；`4xxxx` / `5xxxx` 业务码（前三位对应 HTTP 语义，后两位是模块内序号）。
/// 前端 http-client 自造的传输层失败码都是负数，不会与这里撞车。
#[derive(Debug, Error)]
pub enum ApiError {
    /// 参数校验失败，消息直接给用户看。
    #[error("{0}")]
    Invalid(String),
    /// 未登录或会话过期。前端据此跳登录页。
    #[error("login required")]
    Unauthenticated,
    /// 模块定义的业务错误，见各模块的 `error.rs`。
    #[error("{message}")]
    Business {
        code: i32,
        errcode: &'static str,
        message: String,
    },
    /// 内部错误：细节只进日志，不回给调用方。
    #[error(transparent)]
    Internal(#[from] anyhow::Error),
}

impl ApiError {
    /// 构造业务错误；各模块的错误枚举经 `From` 转成它。
    pub fn business(code: i32, errcode: &'static str, message: impl Into<String>) -> Self {
        Self::Business {
            code,
            errcode,
            message: message.into(),
        }
    }

    fn parts(&self) -> (i32, &'static str, String) {
        match self {
            Self::Invalid(message) => (400, "ERR_COMMON_INVALID", message.clone()),
            Self::Unauthenticated => (401, "ERR_AUTH_REQUIRED", self.to_string()),
            Self::Business { code, errcode, message } => (*code, errcode, message.clone()),
            Self::Internal(err) => {
                error!(error = ?err, "internal error");
                (500, "ERR_INTERNAL", "internal error".to_owned())
            }
        }
    }
}

/// 数据库错误（如事务提交失败）一律算内部错误，细节只进日志。
impl From<sea_orm::DbErr> for ApiError {
    fn from(err: sea_orm::DbErr) -> Self {
        Self::Internal(err.into())
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        let (code, errcode, message) = self.parts();
        Json(Envelope::<()>::failure(code, errcode, message)).into_response()
    }
}
