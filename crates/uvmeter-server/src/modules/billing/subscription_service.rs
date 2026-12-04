use std::collections::HashMap;

use chrono::Utc;
use sea_orm::ActiveValue;
use tracing::info;

use crate::entity::t_subscriptions;
use crate::http::error::ApiError;
use crate::modules::auth::domain::User;
use crate::modules::billing::catalog::{BillingInterval, Plan, PlanCatalog, PlanCode};
use crate::modules::billing::domain::{
    BillingOverview, ChangeAction, ChangeOption, ChangeTiming, EndedReason, Millis, PaymentView, PendingChangeView,
    PlanView, PortalView, SubscriptionStatus, SubscriptionView,
};
use crate::modules::billing::error::BillingError;
use crate::modules::billing::gateway::WaffoGateway;
use crate::modules::billing::payment_repository::PaymentRepository;
use crate::modules::billing::plan_change_policy::PlanChangePolicy;
use crate::modules::billing::price_repository::PriceRepository;
use crate::modules::billing::subscription_policy::SubscriptionPolicy;
use crate::modules::billing::subscription_repository::SubscriptionRepository;

/// 「我的订阅」：Plan & usage 页（设计稿 10）上看与点的那几件事 —— 现在的套餐与订阅、取消 / 恢复自动续费、客户门户、账单。
///
/// 结账在 `CheckoutService`、回调在 `PaymentEventService`。取消 / 恢复都**按渠道返回的结果当场落本地**、不等回调
/// （用户点完就该看到结果），并把 `last_event_at` 记成此刻 —— 之后迟到的、发生在此刻之前的旧事件不会把状态改回去（照 meme）。
#[derive(Debug, Clone)]
pub struct SubscriptionService {
    gateway: Option<WaffoGateway>,
    subscriptions: SubscriptionRepository,
    prices: PriceRepository,
    payments: PaymentRepository,
    /// 免费内测（`BillingConfig::free_beta`）：打开时概览报「不能买」，取消 / 恢复 / 门户 / 账单照常（管的是已付的钱）。
    free_beta: bool,
}

impl SubscriptionService {
    /// 账单列表最多给多少行（一个账号一年十几笔；更早的在 Waffo 客户门户里看）。
    const PAYMENT_LIST_LIMIT: u64 = 100;

    pub fn new(
        gateway: Option<WaffoGateway>,
        subscriptions: SubscriptionRepository,
        prices: PriceRepository,
        payments: PaymentRepository,
        free_beta: bool,
    ) -> Self {
        Self {
            gateway,
            subscriptions,
            prices,
            payments,
            free_beta,
        }
    }

    /// 此刻是否免费内测。前端只从 `/api/auth/me` 的 `free_beta` 读它（`AuthController` 调这里），计费概览也用这里，
    /// 不各读一遍配置。
    pub fn free_beta(&self) -> bool {
        self.free_beta
    }

    /// `GET /api/billing/subscription`
    pub async fn overview(&self, user: &User) -> Result<BillingOverview, ApiError> {
        let now_ms = Utc::now().timestamp_millis();
        let row = self.current(user.user_id.0, now_ms).await?;
        let plan = Self::entitled_plan(row.as_ref(), now_ms);
        // 内测时 change_options 也随之全是 Unavailable，与结账的 40331 一致（同一个 payable 判据，不另写一份）
        let payable = self.gateway.is_some() && !self.free_beta();
        let change_options = match &row {
            Some(row) => Self::change_options(row, &self.prices.all().await?, payable, now_ms),
            None => Vec::new(),
        };
        Ok(BillingOverview {
            plan: PlanView {
                plan_code: plan.code,
                name: plan.name,
                pageviews: plan.pageviews,
                sites: plan.sites,
            },
            subscription: row.map(Self::view),
            change_options,
            payable,
            free_beta: self.free_beta(),
        })
    }

    /// `POST /api/billing/subscription/cancel`：本期结束后不再续费，本期照常用。已在取消中直接返回（幂等）。
    ///
    /// 有**待生效的换方案**时，取消的是那张待生效的新单（渠道上它还是 pending，立即取消、到时不再激活不再扣款）：
    /// 旧单在渠道确认变更那一刻就已经是 canceling、且永远不能恢复，所以旧订阅照常用到本期末就结束 —— 本地直接记成取消中。
    pub async fn cancel(&self, user: &User) -> Result<BillingOverview, ApiError> {
        let gateway = self.gateway.as_ref().ok_or(BillingError::Unavailable)?;
        let now_ms = Utc::now().timestamp_millis();
        let row = self.manageable(user.user_id.0, now_ms).await?;
        let canceled_at = row.canceled_at.unwrap_or(now_ms);

        if let Some(pending) = &row.pending_external_subscription_id {
            gateway.cancel(pending).await?;
            let patch = t_subscriptions::ActiveModel {
                status: ActiveValue::Set(SubscriptionStatus::Canceling),
                canceled_at: ActiveValue::Set(Some(canceled_at)),
                last_event_at: ActiveValue::Set(Some(now_ms)),
                pending_price_code: ActiveValue::Set(None),
                pending_external_subscription_id: ActiveValue::Set(None),
                pending_change_at: ActiveValue::Set(None),
                ..Default::default()
            };
            self.subscriptions.patch(row.id, patch).await?;
            info!(user_id = row.user_id, subscription_id = row.id, "subscription canceled with its pending plan change");
            return self.overview(user).await;
        }

        if row.status == SubscriptionStatus::Canceling {
            return self.overview(user).await;
        }
        let status = gateway.cancel(&row.external_subscription_id).await?;
        let mut patch = t_subscriptions::ActiveModel {
            status: ActiveValue::Set(status),
            canceled_at: ActiveValue::Set(Some(canceled_at)),
            last_event_at: ActiveValue::Set(Some(now_ms)),
            ..Default::default()
        };
        // 渠道回已终止：欠费的被立即取消，或渠道早已终止、本地没收到回调。两种都把本地终止、周期收到此刻（照 meme / prow）
        if status == SubscriptionStatus::Ended {
            patch.ended_reason = ActiveValue::Set(Some(EndedReason::Canceled));
            patch.current_period_end = ActiveValue::Set(row.current_period_end.min(now_ms));
        }
        self.subscriptions.patch(row.id, patch).await?;
        info!(user_id = row.user_id, subscription_id = row.id, ?status, "subscription canceled");
        self.overview(user).await
    }

    /// `POST /api/billing/subscription/resume`：撤销取消、恢复自动续费。只对取消中的有效；渠道拒绝时本地不动。
    pub async fn resume(&self, user: &User) -> Result<BillingOverview, ApiError> {
        let gateway = self.gateway.as_ref().ok_or(BillingError::Unavailable)?;
        let now_ms = Utc::now().timestamp_millis();
        let row = self.manageable(user.user_id.0, now_ms).await?;
        if row.status != SubscriptionStatus::Canceling {
            return Err(BillingError::ResumeNotAllowed.into());
        }
        gateway.resume(&row.external_subscription_id, row.user_id).await?;
        let patch = t_subscriptions::ActiveModel {
            status: ActiveValue::Set(SubscriptionStatus::Active),
            canceled_at: ActiveValue::Set(None),
            last_event_at: ActiveValue::Set(Some(now_ms)),
            ..Default::default()
        };
        self.subscriptions.patch(row.id, patch).await?;
        info!(user_id = row.user_id, subscription_id = row.id, "subscription resumed");
        self.overview(user).await
    }

    /// `POST /api/billing/portal`：Waffo 客户门户（发票、付款方式）。链接带令牌，每次点击现签。
    pub async fn portal(&self, user: &User) -> Result<PortalView, ApiError> {
        let gateway = self.gateway.as_ref().ok_or(BillingError::Unavailable)?;
        Ok(PortalView {
            portal_url: gateway.portal_url(user.user_id.0).await?,
        })
    }

    /// `GET /api/billing/payments`
    pub async fn payments(&self, user: &User) -> Result<Vec<PaymentView>, ApiError> {
        let rows = self
            .payments
            .payments_of(user.user_id.0, Self::PAYMENT_LIST_LIMIT)
            .await?;
        Ok(rows
            .into_iter()
            .map(|row| PaymentView {
                payment_id: row.external_payment_id,
                price_code: row.price_code,
                currency: row.currency,
                amount: row.amount,
                tax_amount: row.tax_amount,
                payment_method: row.payment_method,
                card_last4: row.card_last4,
                paid_at: Millis::to_utc(row.paid_at),
            })
            .collect())
    }

    /// 此刻占着坑的订阅（含欠费、取消中；本期结束 30 天内）。
    async fn current(&self, user_id: i64, now_ms: i64) -> Result<Option<t_subscriptions::Model>, ApiError> {
        Ok(self
            .subscriptions
            .current_of(user_id, SubscriptionPolicy::stale_cutoff(now_ms))
            .await?)
    }

    async fn manageable(&self, user_id: i64, now_ms: i64) -> Result<t_subscriptions::Model, ApiError> {
        self.current(user_id, now_ms)
            .await?
            .ok_or_else(|| BillingError::SubscriptionNotFound.into())
    }

    /// 账号此刻生效的套餐：本期（含 48 小时宽限）还没过完的订阅给它的套餐，否则免费档；欠费的也给（本期内立刻断服会赶走可挽回的用户）。
    /// Phase 4 的用量与站点数上限要从这里取（届时加一个按用户查的公开方法），不各自判断订阅状态；
    /// 那个方法还要先看 `free_beta`：内测期间一律不拦（2026-12-04「所有基于付费校验的逻辑暂时关闭」）。
    /// 这里本身不看开关：概览里的 `plan` 是账号真实的套餐，内测结束后照它收费、照它限量。
    fn entitled_plan(row: Option<&t_subscriptions::Model>, now_ms: i64) -> Plan {
        row.filter(|row| row.current_period_end > SubscriptionPolicy::access_cutoff(now_ms))
            .and_then(|row| PlanCatalog::price(&row.price_code))
            .map_or_else(PlanCatalog::free, |price| price.plan())
    }

    /// 每个付费价格换过去会怎样。**不另写一份规则**：能不能换照 `CheckoutService` 的判据，何时生效直接调 `PlanChangePolicy`
    /// —— 这里说「Switch now」的，结账就一定是立即生效（照 meme 的 `PlanChangeOptions`）。改了结账的拦截条件要回来对齐这里。
    fn change_options(
        row: &t_subscriptions::Model,
        products: &HashMap<String, String>,
        payable: bool,
        now_ms: i64,
    ) -> Vec<ChangeOption> {
        let current = PlanCatalog::price(&row.price_code);
        PlanCatalog::PRICES
            .iter()
            .map(|target| {
                let action = if row.price_code == target.code {
                    ChangeAction::Current
                } else if row.pending_external_subscription_id.is_some()
                    && row.pending_price_code.as_deref() == Some(target.code)
                {
                    ChangeAction::Scheduled
                } else if row.status != SubscriptionStatus::Active
                    || row.pending_external_subscription_id.is_some()
                    || !payable
                    || !products.contains_key(target.code)
                {
                    ChangeAction::Unavailable
                } else {
                    match current.map(|current| PlanChangePolicy::timing(current, *target, row.current_period_end, now_ms)) {
                        Some(Ok(ChangeTiming::Immediate)) => ChangeAction::SwitchNow,
                        Some(Ok(ChangeTiming::NextPeriod)) => ChangeAction::SwitchAtRenewal,
                        Some(Err(_)) | None => ChangeAction::Unavailable,
                    }
                };
                ChangeOption {
                    price_code: target.code,
                    action,
                }
            })
            .collect()
    }

    fn view(row: t_subscriptions::Model) -> SubscriptionView {
        let price = PlanCatalog::price(&row.price_code);
        let pending_change = row
            .pending_external_subscription_id
            .as_ref()
            .and(row.pending_price_code.clone())
            .map(|price_code| PendingChangeView {
                price_code,
                effective_at: row.pending_change_at.map(Millis::to_utc),
            });
        // 行里的价格代码都是开通时按目录核过的，且「上线后不能改」；目录里删掉了才会认不出，那时按免费档 / 月付给出
        SubscriptionView {
            plan_code: price.map_or(PlanCode::Free, |price| price.plan),
            interval: price.map_or(BillingInterval::Month, |price| price.interval),
            price_code: row.price_code,
            status: row.status,
            current_period_start: Millis::to_utc(row.current_period_start),
            current_period_end: Millis::to_utc(row.current_period_end),
            canceled_at: row.canceled_at.map(Millis::to_utc),
            currency: row.currency,
            amount: row.amount,
            pending_change,
        }
    }
}
