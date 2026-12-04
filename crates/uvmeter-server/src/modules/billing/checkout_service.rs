use chrono::Utc;
use tracing::info;
use uvmeter_infra::snowflake::{SnowflakeGenerator, SnowflakeId};

use crate::entity::{t_checkouts, t_subscriptions};
use crate::http::error::ApiError;
use crate::modules::auth::domain::User;
use crate::modules::billing::catalog::{PlanCatalog, Price};
use crate::modules::billing::checkout_repository::{CheckoutRepository, NewCheckout};
use crate::modules::billing::domain::{
    CheckoutCreated, CheckoutInput, CheckoutMode, CheckoutStatus, CheckoutView, Millis, PlanChangeBlock,
    SubscriptionStatus,
};
use crate::modules::billing::error::BillingError;
use crate::modules::billing::gateway::{CheckoutArgs, HostedSession, WaffoGateway};
use crate::modules::billing::plan_change_policy::PlanChangePolicy;
use crate::modules::billing::price_repository::PriceRepository;
use crate::modules::billing::subscription_policy::SubscriptionPolicy;
use crate::modules::billing::subscription_repository::SubscriptionRepository;

/// 结账：**一个入口两种方式**（`POST /api/billing/checkout {price_code}`，照 meme），方式由服务端按用户此刻的订阅定：
///
/// - 还没有订阅 → 新签（`subscribe`）；
/// - 已有 active 的订阅 → 换方案（`plan_change`，Waffo 换方案模式），生效档位由 `PlanChangePolicy` 定；
///   取消中 / 欠费 / 正是这个价格 → 40931；已有待生效的变更 → 40932。
///
/// 每次结账先发本站单号，作为 Waffo 的商户订单号与幂等键；付完款回到 `/billing?checkout=<id>` 轮询 [`Self::status`]。
#[derive(Debug, Clone)]
pub struct CheckoutService {
    gateway: Option<WaffoGateway>,
    prices: PriceRepository,
    subscriptions: SubscriptionRepository,
    checkouts: CheckoutRepository,
    ids: SnowflakeGenerator,
    app_base_url: String,
    /// 免费内测（`BillingConfig::free_beta`）：打开时不开收银台、也不换方案。
    free_beta: bool,
}

impl CheckoutService {
    /// 付完款回到的前端页（Plan & usage，设计稿 10）。与前端路由强耦合，改路由要一起改。
    const SUCCESS_PATH: &'static str = "/billing";

    pub fn new(
        gateway: Option<WaffoGateway>,
        prices: PriceRepository,
        subscriptions: SubscriptionRepository,
        checkouts: CheckoutRepository,
        ids: SnowflakeGenerator,
        app_base_url: &str,
        free_beta: bool,
    ) -> Self {
        Self {
            gateway,
            prices,
            subscriptions,
            checkouts,
            ids,
            app_base_url: app_base_url.trim_end_matches('/').to_owned(),
            free_beta,
        }
    }

    /// `POST /api/billing/checkout`：开收银台或换方案确认页。
    ///
    /// 内测期间先于一切拦下（40331）：放过去就是让人在「免费」的时候付钱。已有订阅的换方案也一起拦 ——
    /// 内测里换档没有意义（量与站点数都不限），升级还会立即扣款。
    pub async fn checkout(&self, user: &User, input: CheckoutInput) -> Result<CheckoutCreated, ApiError> {
        if self.free_beta {
            return Err(BillingError::FreeBeta.into());
        }
        let gateway = self.gateway.as_ref().ok_or(BillingError::Unavailable)?;
        let price = PlanCatalog::price(&input.price_code).ok_or(BillingError::PriceUnavailable)?;
        let product_id = self
            .prices
            .product_of(price.code)
            .await?
            .ok_or(BillingError::PriceUnavailable)?;
        let user_id = user.user_id.0;
        let now_ms = Utc::now().timestamp_millis();
        let origin = self.changeable_subscription(user_id, price, now_ms).await?;

        let checkout_id = self.ids.next_id();
        let args = CheckoutArgs {
            checkout_id,
            user_id,
            buyer_email: user.email.clone(),
            price,
            product_id,
            success_url: format!("{}{}?checkout={checkout_id}", self.app_base_url, Self::SUCCESS_PATH),
        };
        let (mode, change_timing, session) = match &origin {
            None => (CheckoutMode::Subscribe, None, gateway.create_checkout(&args).await?),
            Some(current) => {
                let current_price = PlanCatalog::price(&current.price_code).ok_or(BillingError::SubscriptionNotFound)?;
                let timing = PlanChangePolicy::timing(current_price, price, current.current_period_end, now_ms)
                    .map_err(BillingError::PlanChangeBlocked)?;
                let session = gateway
                    .create_plan_change(&args, &current.external_subscription_id, timing)
                    .await?;
                (CheckoutMode::PlanChange, Some(timing), session)
            }
        };
        let HostedSession {
            session_id,
            url,
            expires_at_ms,
        } = session;
        self.checkouts
            .insert(NewCheckout {
                id: checkout_id,
                user_id,
                price_code: price.code.to_owned(),
                mode,
                external_session_id: session_id,
                origin_subscription_id: origin.as_ref().map(|current| current.id),
                change_timing,
                expires_at: expires_at_ms,
            })
            .await?;
        // 收银台地址带买家令牌，不进日志
        info!(user_id, checkout_id, price_code = price.code, ?mode, ?change_timing, "checkout created");
        Ok(CheckoutCreated {
            checkout_id: SnowflakeId(checkout_id),
            checkout_url: url,
            mode,
            change_timing,
            expires_at: Millis::to_utc(expires_at_ms),
        })
    }

    /// `GET /api/billing/checkouts/{checkout_id}`：一次结账的结果（只看自己的）。
    pub async fn status(&self, user: &User, checkout_id: &str) -> Result<CheckoutView, ApiError> {
        let id: i64 = checkout_id.parse().map_err(|_| BillingError::CheckoutNotFound)?;
        let row = self
            .checkouts
            .find(id)
            .await?
            .filter(|row| row.user_id == user.user_id.0)
            .ok_or(BillingError::CheckoutNotFound)?;
        Ok(Self::view(row, Utc::now().timestamp_millis()))
    }

    /// 要被换掉的那份订阅；没有（新签）为 `None`。
    async fn changeable_subscription(
        &self,
        user_id: i64,
        price: Price,
        now_ms: i64,
    ) -> Result<Option<t_subscriptions::Model>, ApiError> {
        let Some(current) = self
            .subscriptions
            .current_of(user_id, SubscriptionPolicy::stale_cutoff(now_ms))
            .await?
        else {
            return Ok(None);
        };
        // 渠道只给 active 的订阅换方案：取消中先恢复、欠费先补款或等它结束
        if current.status != SubscriptionStatus::Active || current.price_code == price.code {
            return Err(BillingError::AlreadySubscribed.into());
        }
        if current.pending_external_subscription_id.is_some() {
            return Err(BillingError::PlanChangeBlocked(PlanChangeBlock::ChangePending).into());
        }
        Ok(Some(current))
    }

    /// 还开着、但会话已过期的单按 expired 给出（库里不靠定时任务改状态）。
    fn view(row: t_checkouts::Model, now_ms: i64) -> CheckoutView {
        let status = if row.status == CheckoutStatus::Open && row.expires_at <= now_ms {
            CheckoutStatus::Expired
        } else {
            row.status
        };
        CheckoutView {
            checkout_id: SnowflakeId(row.id),
            mode: row.mode,
            status,
            price_code: row.price_code,
            completed_at: row.completed_at.map(Millis::to_utc),
        }
    }
}
