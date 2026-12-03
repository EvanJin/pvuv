//! 计费域（Phase 3，2026-12-04）：订阅套餐、Waffo Pancake 结账与换方案、回调、取消 / 恢复、客户门户、账单。
//!
//! 业务规则照 meme 的 `docs/backend/payment-waffo.md` 与 `modules/billing` 移植（去掉了本仓没有的加购、额度桶、人工授予）；
//! Waffo 协议在 `uvmeter_infra::waffo`，这里只认业务。套餐与价格在 [`catalog::PlanCatalog`]（与前端同一组数字）。

pub mod catalog;
pub mod catalog_sync;
pub mod checkout_repository;
pub mod checkout_service;
pub mod controller;
pub mod domain;
pub mod error;
pub mod gateway;
pub mod payment_event;
pub mod payment_event_service;
pub mod payment_repository;
pub mod plan_change_policy;
pub mod price_repository;
pub mod subscription_policy;
pub mod subscription_repository;
pub mod subscription_service;

use axum::Router;
use axum::routing::{get, post};

use crate::http::state::AppState;
use crate::modules::billing::controller::BillingController;

/// 计费域的路由装配（挂在 `/api` 下）。
pub struct BillingModule;

impl BillingModule {
    pub fn router() -> Router<AppState> {
        Router::new()
            .route("/billing/checkout", post(BillingController::checkout))
            .route("/billing/checkouts/{checkout_id}", get(BillingController::checkout_status))
            .route("/billing/subscription", get(BillingController::subscription))
            .route("/billing/subscription/cancel", post(BillingController::cancel))
            .route("/billing/subscription/resume", post(BillingController::resume))
            .route("/billing/portal", post(BillingController::portal))
            .route("/billing/payments", get(BillingController::payments))
            .route("/billing/webhooks/waffo", post(BillingController::waffo_webhook))
    }
}
