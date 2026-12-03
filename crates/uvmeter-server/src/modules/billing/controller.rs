use axum::extract::{Path, State};
use axum::http::{HeaderMap, StatusCode};
use uvmeter_infra::waffo::webhook::WaffoWebhookVerifier;

use crate::http::envelope::ApiOk;
use crate::http::error::ApiError;
use crate::http::extract::ApiJson;
use crate::http::state::AppState;
use crate::modules::auth::current_user::CurrentUser;
use crate::modules::billing::domain::{
    BillingOverview, CheckoutCreated, CheckoutInput, CheckoutView, PaymentView, PortalView,
};
use crate::modules::billing::payment_event_service::WebhookOutcome;

/// 计费接口（挂在 `/api` 下）。除回调外全部需要登录。
pub struct BillingController;

impl BillingController {
    /// `POST /api/billing/checkout`
    pub async fn checkout(
        State(state): State<AppState>,
        CurrentUser(user): CurrentUser,
        ApiJson(input): ApiJson<CheckoutInput>,
    ) -> Result<ApiOk<CheckoutCreated>, ApiError> {
        Ok(ApiOk(state.checkout.checkout(&user, input).await?))
    }

    /// `GET /api/billing/checkouts/{checkout_id}`
    pub async fn checkout_status(
        State(state): State<AppState>,
        CurrentUser(user): CurrentUser,
        Path(checkout_id): Path<String>,
    ) -> Result<ApiOk<CheckoutView>, ApiError> {
        Ok(ApiOk(state.checkout.status(&user, &checkout_id).await?))
    }

    /// `GET /api/billing/subscription`
    pub async fn subscription(
        State(state): State<AppState>,
        CurrentUser(user): CurrentUser,
    ) -> Result<ApiOk<BillingOverview>, ApiError> {
        Ok(ApiOk(state.subscription.overview(&user).await?))
    }

    /// `POST /api/billing/subscription/cancel`
    pub async fn cancel(
        State(state): State<AppState>,
        CurrentUser(user): CurrentUser,
    ) -> Result<ApiOk<BillingOverview>, ApiError> {
        Ok(ApiOk(state.subscription.cancel(&user).await?))
    }

    /// `POST /api/billing/subscription/resume`
    pub async fn resume(
        State(state): State<AppState>,
        CurrentUser(user): CurrentUser,
    ) -> Result<ApiOk<BillingOverview>, ApiError> {
        Ok(ApiOk(state.subscription.resume(&user).await?))
    }

    /// `POST /api/billing/portal`
    pub async fn portal(State(state): State<AppState>, CurrentUser(user): CurrentUser) -> Result<ApiOk<PortalView>, ApiError> {
        Ok(ApiOk(state.subscription.portal(&user).await?))
    }

    /// `GET /api/billing/payments`
    pub async fn payments(
        State(state): State<AppState>,
        CurrentUser(user): CurrentUser,
    ) -> Result<ApiOk<Vec<PaymentView>>, ApiError> {
        Ok(ApiOk(state.subscription.payments(&user).await?))
    }

    /// `POST /api/billing/webhooks/waffo`：Waffo 回调。
    ///
    /// 不走信封、不要登录：调用方是 Waffo，它只看 HTTP 状态决定要不要重投。请求体按**原始文本**收（验签要原文，
    /// 不能用 JSON 提取器解析后再序列化）；请求体与签名头不进日志（TraceLayer 默认只记方法、路径、状态）。
    pub async fn waffo_webhook(State(state): State<AppState>, headers: HeaderMap, body: String) -> StatusCode {
        let signature = headers
            .get(WaffoWebhookVerifier::SIGNATURE_HEADER)
            .and_then(|value| value.to_str().ok());
        match state.payment_events.handle(signature, &body).await {
            WebhookOutcome::Accepted => StatusCode::OK,
            WebhookOutcome::Rejected => StatusCode::UNAUTHORIZED,
            WebhookOutcome::Unavailable => StatusCode::SERVICE_UNAVAILABLE,
            WebhookOutcome::Retry => StatusCode::INTERNAL_SERVER_ERROR,
        }
    }
}
