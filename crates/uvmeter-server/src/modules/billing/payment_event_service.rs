use anyhow::bail;
use chrono::Utc;
use sea_orm::ActiveValue;
use tracing::{debug, error, info, warn};
use uvmeter_infra::waffo::webhook::WebhookRejected;

use crate::entity::{t_checkouts, t_subscriptions};
use crate::modules::billing::catalog::{PlanCatalog, Price};
use crate::modules::billing::checkout_repository::CheckoutRepository;
use crate::modules::billing::domain::{EndedReason, SubscriptionStatus};
use crate::modules::billing::gateway::WaffoGateway;
use crate::modules::billing::payment_event::{PaymentAction, PaymentEvent};
use crate::modules::billing::payment_repository::PaymentRepository;
use crate::modules::billing::subscription_policy::SubscriptionPolicy;
use crate::modules::billing::subscription_repository::{NewSubscription, SubscriptionRepository};

/// Waffo 回调：验签 → 登记流水（去重）→ 落成本地状态 → 写回结果。业务规则照 meme 的 `PaymentEventService` 移植。
///
/// 应答码决定 Waffo 会不会重投：
/// - 处理完、重复投递、需要人工但重投也不会好 → 200（错误记在流水上，日志 error 一条）；
/// - 验签不过、不是本店 / 本环境 → 401；没配 Waffo → 503；
/// - 暂时处理不了（库出错、开通事件还没到的乱序）→ 500，等 Waffo 重投。
///
/// **还没做的**（照 meme 要补）：定时重放没处理成的流水（Waffo 的重投在约半小时后停止）、每 6 小时对账（周期早已结束却没等来
/// 续费 / 终止事件的订阅、开了 15 分钟还没完成的结账，去 Waffo GraphQL 查一次补上）。在那之前，`processed_at` 为空的流水要人工看。
#[derive(Debug, Clone)]
pub struct PaymentEventService {
    gateway: Option<WaffoGateway>,
    subscriptions: SubscriptionRepository,
    checkouts: CheckoutRepository,
    payments: PaymentRepository,
}

/// 回调处理的结果（controller 据此给 HTTP 状态）。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum WebhookOutcome {
    /// 200：处理完、重复、或已转人工。
    Accepted,
    /// 401：验签不过、不是本店或本环境。
    Rejected,
    /// 503：没配 Waffo。
    Unavailable,
    /// 500：请 Waffo 重投。
    Retry,
}

/// 一条事件处理完的结论：归属用户，以及需要人工核对的说明（有就写进流水的 `error`）。
#[derive(Debug)]
struct Applied {
    user_id: Option<i64>,
    manual: Option<String>,
}

impl Applied {
    fn done(user_id: i64) -> Self {
        Self {
            user_id: Some(user_id),
            manual: None,
        }
    }

    fn manual(user_id: Option<i64>, message: String) -> Self {
        Self {
            user_id,
            manual: Some(message),
        }
    }
}

impl PaymentEventService {
    pub fn new(
        gateway: Option<WaffoGateway>,
        subscriptions: SubscriptionRepository,
        checkouts: CheckoutRepository,
        payments: PaymentRepository,
    ) -> Self {
        Self {
            gateway,
            subscriptions,
            checkouts,
            payments,
        }
    }

    /// `POST /api/billing/webhooks/waffo`。`raw_body` 必须是原始请求体（验签用），请求体与签名头都不进日志。
    pub async fn handle(&self, signature: Option<&str>, raw_body: &str) -> WebhookOutcome {
        let Some(gateway) = &self.gateway else {
            return WebhookOutcome::Unavailable;
        };
        let now_ms = Utc::now().timestamp_millis();
        let event = match gateway.verify_webhook(signature, raw_body, now_ms) {
            Ok(event) => event,
            // 没带签名头的一定不是 Waffo：回调地址是公开的，被扫描时每个请求一条 WARN 会挤占线上日志额度，降到 DEBUG（线上默认不记）。
            // 带了头却验不过（签名、店铺、环境不对）更可能是配置错了，留 WARN（2026-12-04 用户定）
            Err(WebhookRejected::MissingHeader) => {
                debug!(reason = %WebhookRejected::MissingHeader, "waffo webhook rejected");
                return WebhookOutcome::Rejected;
            }
            Err(err) => {
                warn!(reason = %err, "waffo webhook rejected");
                return WebhookOutcome::Rejected;
            }
        };
        match self.process(&event).await {
            Ok(()) => WebhookOutcome::Accepted,
            Err(err) => {
                warn!(error = ?err, delivery_id = %event.delivery_id, event_type = %event.event_type, "waffo webhook failed, waiting for redelivery");
                WebhookOutcome::Retry
            }
        }
    }

    async fn process(&self, event: &PaymentEvent) -> anyhow::Result<()> {
        let claim = self.payments.claim_event(event).await?;
        if claim.already_processed {
            return Ok(());
        }
        match self.apply(event).await {
            Ok(applied) => {
                if let Some(message) = &applied.manual {
                    error!(delivery_id = %event.delivery_id, event_type = %event.event_type, error = %message, "payment event needs manual review");
                }
                self.payments
                    .finish_event(claim.id, applied.user_id, applied.manual, true)
                    .await
            }
            Err(err) => {
                self.payments
                    .finish_event(claim.id, event.user_id, Some(format!("{err:#}")), false)
                    .await?;
                Err(err)
            }
        }
    }

    async fn apply(&self, event: &PaymentEvent) -> anyhow::Result<Applied> {
        match event.action {
            PaymentAction::Ignored => Ok(Applied {
                user_id: event.user_id,
                manual: None,
            }),
            PaymentAction::Paid => self.record_payment(event).await,
            PaymentAction::Activated => self.activate(event).await,
            PaymentAction::PlanChangeScheduled => self.plan_change_scheduled(event).await,
            PaymentAction::PlanChangeFailed => self.plan_change_failed(event).await,
            PaymentAction::PlanChanged => self.plan_changed(event).await,
            PaymentAction::Renewed
            | PaymentAction::PastDue
            | PaymentAction::Canceling
            | PaymentAction::Uncanceled
            | PaymentAction::Ended => self.lifecycle(event).await,
        }
    }

    // ─── 付款 ───────────────────────────────────────────────────────────────

    /// 扣款（首付、续费、补扣、换方案差价）：只记付款，不依赖订阅行 —— 扣款回调常比开通回调先到。
    async fn record_payment(&self, event: &PaymentEvent) -> anyhow::Result<Applied> {
        let Some(charge) = &event.charge else {
            return Ok(Applied::manual(event.user_id, format!("{} 缺少付款 id / 币种 / 金额，付款未记账", event.event_type)));
        };
        let checkout = self.checkout_of(event).await?;
        let Some(user_id) = self.user_of(event, checkout.as_ref()).await? else {
            return self.orphan(event);
        };
        self.payments.record_payment(user_id, event, charge).await?;
        Ok(Applied::done(user_id))
    }

    // ─── 开通 ───────────────────────────────────────────────────────────────

    /// 新签开通。
    /// - 同一份订阅的开通重复到达：只刷新周期（已终止的不复活）；
    /// - 用户已有另一份未终止的订阅（重复付款）：**自动在渠道取消新单**，记一行 `ended(duplicate)`、转人工退款。
    async fn activate(&self, event: &PaymentEvent) -> anyhow::Result<Applied> {
        let Some(order_id) = event.external_order_id.as_deref() else {
            return Ok(Applied::manual(event.user_id, format!("{} 缺少订单 id", event.event_type)));
        };
        if let Some(existing) = self.subscriptions.by_external(order_id).await? {
            if existing.status != SubscriptionStatus::Ended {
                let mut patch = Self::period_patch(event);
                patch.status = ActiveValue::Set(SubscriptionStatus::Active);
                patch.last_event_at = ActiveValue::Set(Some(event.occurred_at_ms));
                self.subscriptions.patch(existing.id, patch).await?;
            }
            return Ok(Applied::done(existing.user_id));
        }

        let checkout = self.checkout_of(event).await?;
        let user_id = self.user_of(event, checkout.as_ref()).await?;
        let price = Self::price_of(event, checkout.as_ref());
        let (Some(user_id), Some(price), Some(start), Some(end)) =
            (user_id, price, event.period_start_ms, event.period_end_ms)
        else {
            return Ok(Applied::manual(
                user_id,
                format!(
                    "开通事件缺少必要字段（用户 / 价格 price_code={} / 周期），无法建订阅",
                    event.price_code.as_deref().unwrap_or("空")
                ),
            ));
        };

        let now_ms = Utc::now().timestamp_millis();
        let values = NewSubscription {
            user_id,
            price_code: price.code.to_owned(),
            status: SubscriptionStatus::Active,
            ended_reason: None,
            current_period_start: start,
            current_period_end: end,
            canceled_at: None,
            external_subscription_id: order_id.to_owned(),
            currency: event.currency.clone(),
            amount: event.amount.clone(),
            checkout_id: checkout.as_ref().map(|checkout| checkout.id),
            last_event_at: Some(event.occurred_at_ms),
        };
        let tx = self.subscriptions.begin().await?;
        // 回调丢了而一直没终止的旧订阅先收尾，不然它占着「一人一份」的唯一位，新签会被误判成重复付款
        self.subscriptions
            .end_stale(&tx, user_id, SubscriptionPolicy::stale_cutoff(now_ms))
            .await?;
        let created = self.subscriptions.insert(&tx, values.clone()).await?;
        if let (Some(_), Some(checkout)) = (&created, &checkout) {
            self.checkouts
                .complete(&tx, checkout.id, Some(order_id), event.occurred_at_ms)
                .await?;
        }
        tx.commit().await?;
        if let Some(created) = created {
            info!(user_id, price_code = price.code, subscription_id = created.id, "subscription activated");
            return Ok(Applied::done(user_id));
        }

        // 没插进去：要么并发的另一次投递先建好了，要么用户确实已有另一份未终止的订阅
        if self.subscriptions.by_external(order_id).await?.is_some() {
            return Ok(Applied::done(user_id));
        }
        let cancel_note = self.cancel_quietly(order_id).await;
        let duplicate = NewSubscription {
            status: SubscriptionStatus::Ended,
            ended_reason: Some(EndedReason::Duplicate),
            current_period_end: now_ms,
            canceled_at: Some(now_ms),
            checkout_id: None,
            ..values
        };
        // 已终止的行不受「一人一份」唯一索引约束，插得进去；留着它，人工退款时有据可查
        let tx = self.subscriptions.begin().await?;
        self.subscriptions.insert(&tx, duplicate).await?;
        tx.commit().await?;
        Ok(Applied::manual(
            Some(user_id),
            format!("用户已有另一份生效订阅，本次付款形成重复订阅：{cancel_note}，需人工退款"),
        ))
    }

    // ─── 换方案 ─────────────────────────────────────────────────────────────

    /// 换方案已确认、下个周期生效：在**旧**订阅上记下待生效的变更，套餐一格不动（旧单此时在渠道已是 canceling，
    /// 但已付的周期还在跑）。结账标记完成（买家确认了）。
    async fn plan_change_scheduled(&self, event: &PaymentEvent) -> anyhow::Result<Applied> {
        let checkout = self.checkout_of(event).await?;
        let Some(old) = self.change_origin_of(checkout.as_ref()).await? else {
            return self.orphan(event);
        };
        let price = Self::price_of(event, checkout.as_ref());
        let patch = t_subscriptions::ActiveModel {
            pending_price_code: ActiveValue::Set(price.map(|price| price.code.to_owned())),
            pending_external_subscription_id: ActiveValue::Set(event.external_order_id.clone()),
            pending_change_at: ActiveValue::Set(Some(event.change_effective_at_ms.unwrap_or(old.current_period_end))),
            ..Default::default()
        };
        let tx = self.subscriptions.begin().await?;
        self.subscriptions.update(&tx, old.id, patch).await?;
        if let Some(checkout) = &checkout {
            self.checkouts
                .complete(&tx, checkout.id, event.external_order_id.as_deref(), event.occurred_at_ms)
                .await?;
        }
        tx.commit().await?;
        if price.is_none() {
            return Ok(Applied::manual(
                Some(old.user_id),
                format!("预约的换方案认不出新价格（price_code={}）", event.price_code.as_deref().unwrap_or("空")),
            ));
        }
        Ok(Applied::done(old.user_id))
    }

    /// 换方案没成：清掉旧订阅上的待生效变更（若是这一单），原方案继续。`orderStatus = canceled` 说的是那张开不起来的
    /// **新单**，不是用户的订阅（文档特意警告：在这里撤套餐是 bug）。还开着的结账标记没成。
    async fn plan_change_failed(&self, event: &PaymentEvent) -> anyhow::Result<Applied> {
        let checkout = self.checkout_of(event).await?;
        let old = match event.external_order_id.as_deref() {
            Some(order_id) => self.subscriptions.by_pending_external(order_id).await?,
            None => None,
        };
        let old = match old {
            Some(old) => Some(old),
            None => self.change_origin_of(checkout.as_ref()).await?,
        };
        let tx = self.subscriptions.begin().await?;
        if let Some(old) = &old
            && old.pending_external_subscription_id.is_some()
            && old.pending_external_subscription_id == event.external_order_id
        {
            let patch = t_subscriptions::ActiveModel {
                pending_price_code: ActiveValue::Set(None),
                pending_external_subscription_id: ActiveValue::Set(None),
                pending_change_at: ActiveValue::Set(None),
                ..Default::default()
            };
            self.subscriptions.update(&tx, old.id, patch).await?;
        }
        if let Some(checkout) = &checkout {
            self.checkouts.expire(&tx, checkout.id).await?;
        }
        tx.commit().await?;
        let user_id = match &old {
            Some(old) => Some(old.user_id),
            None => self.user_of(event, checkout.as_ref()).await?,
        };
        Ok(Applied { user_id, manual: None })
    }

    /// 换方案生效（落在**新**订单号上）：一个事务里结束旧行、建新行、完成结账。认不出新价格时不猜，转人工。
    async fn plan_changed(&self, event: &PaymentEvent) -> anyhow::Result<Applied> {
        let Some(order_id) = event.external_order_id.as_deref() else {
            return Ok(Applied::manual(event.user_id, format!("{} 缺少订单 id", event.event_type)));
        };
        if let Some(existing) = self.subscriptions.by_external(order_id).await? {
            return Ok(Applied::done(existing.user_id));
        }
        let checkout = self.checkout_of(event).await?;
        let old = match self.subscriptions.by_pending_external(order_id).await? {
            Some(old) => Some(old),
            None => self.change_origin_of(checkout.as_ref()).await?,
        };
        let user_id = match &old {
            Some(old) => Some(old.user_id),
            None => self.user_of(event, checkout.as_ref()).await?,
        };
        let Some(user_id) = user_id else {
            return self.orphan(event);
        };
        let price = Self::price_of(event, checkout.as_ref());
        let (Some(price), Some(start), Some(end)) = (price, event.period_start_ms, event.period_end_ms) else {
            return Ok(Applied::manual(
                Some(user_id),
                format!(
                    "换方案事件认不出新价格或缺周期（price_code={}），原订阅未变",
                    event.price_code.as_deref().unwrap_or("空")
                ),
            ));
        };

        let switched_at = event.change_effective_at_ms.unwrap_or(event.occurred_at_ms);
        let tx = self.subscriptions.begin().await?;
        if let Some(old) = &old {
            let patch = t_subscriptions::ActiveModel {
                status: ActiveValue::Set(SubscriptionStatus::Ended),
                ended_reason: ActiveValue::Set(Some(EndedReason::PlanChanged)),
                current_period_end: ActiveValue::Set(old.current_period_end.min(switched_at)),
                pending_price_code: ActiveValue::Set(None),
                pending_external_subscription_id: ActiveValue::Set(None),
                pending_change_at: ActiveValue::Set(None),
                last_event_at: ActiveValue::Set(Some(event.occurred_at_ms)),
                ..Default::default()
            };
            self.subscriptions.update(&tx, old.id, patch).await?;
        }
        let created = self
            .subscriptions
            .insert(
                &tx,
                NewSubscription {
                    user_id,
                    price_code: price.code.to_owned(),
                    status: SubscriptionStatus::Active,
                    ended_reason: None,
                    current_period_start: start,
                    current_period_end: end,
                    canceled_at: None,
                    external_subscription_id: order_id.to_owned(),
                    currency: event.currency.clone(),
                    amount: event.amount.clone(),
                    checkout_id: checkout.as_ref().map(|checkout| checkout.id),
                    last_event_at: Some(event.occurred_at_ms),
                },
            )
            .await?;
        let Some(created) = created else {
            // 旧行的结束一起回滚：新行建不进去，说明用户还有别的未终止订阅，不能让他两头落空
            drop(tx);
            return Ok(Applied::manual(
                Some(user_id),
                format!(
                    "换方案生效但新订阅建不进去（用户还有别的未终止订阅，原订阅 {}），需人工核对",
                    old.map_or_else(|| "未找到".to_owned(), |old| old.id.to_string())
                ),
            ));
        };
        if let Some(checkout) = &checkout {
            self.checkouts
                .complete(&tx, checkout.id, Some(order_id), event.occurred_at_ms)
                .await?;
        }
        tx.commit().await?;
        info!(user_id, from = old.as_ref().map(|old| old.id), to = created.id, price_code = price.code, "subscription plan changed");
        if old.is_none() {
            return Ok(Applied::manual(
                Some(user_id),
                format!("换方案生效但找不到原订阅（新订单 {order_id}），已按新订阅入账，需人工核对原订阅"),
            ));
        }
        Ok(Applied::done(user_id))
    }

    // ─── 生命周期（续费、欠费、取消、终止）─────────────────────────────────

    /// 照 meme / prow 的状态机。更早的事件乱序到达时跳过；终止是终态。
    async fn lifecycle(&self, event: &PaymentEvent) -> anyhow::Result<Applied> {
        let Some(order_id) = event.external_order_id.as_deref() else {
            return Ok(Applied::manual(event.user_id, format!("{} 缺少订单 id", event.event_type)));
        };
        let Some(existing) = self.subscriptions.by_external(order_id).await? else {
            return self.orphan(event);
        };
        let user_id = existing.user_id;
        if existing.last_event_at.is_some_and(|last| event.occurred_at_ms <= last) {
            info!(delivery_id = %event.delivery_id, subscription_id = existing.id, "skip stale payment event");
            return Ok(Applied::done(user_id));
        }
        if existing.status == SubscriptionStatus::Ended {
            if event.action == PaymentAction::Renewed {
                return Ok(Applied::manual(
                    Some(user_id),
                    format!("已终止的订阅（{}）在渠道侧又续费扣款，需人工退款并在渠道取消", existing.id),
                ));
            }
            return Ok(Applied::done(user_id));
        }
        let Some(patch) = Self::lifecycle_patch(event, &existing) else {
            return Ok(Applied::done(user_id));
        };
        self.subscriptions.patch(existing.id, patch).await?;
        Ok(Applied::done(user_id))
    }

    fn lifecycle_patch(event: &PaymentEvent, existing: &t_subscriptions::Model) -> Option<t_subscriptions::ActiveModel> {
        let mut patch = t_subscriptions::ActiveModel {
            last_event_at: ActiveValue::Set(Some(event.occurred_at_ms)),
            ..Default::default()
        };
        match event.action {
            PaymentAction::Renewed => {
                patch = Self::period_patch(event);
                patch.last_event_at = ActiveValue::Set(Some(event.occurred_at_ms));
                patch.status = ActiveValue::Set(SubscriptionStatus::Active);
                patch.canceled_at = ActiveValue::Set(None);
            }
            PaymentAction::PastDue => patch.status = ActiveValue::Set(SubscriptionStatus::PastDue),
            PaymentAction::Canceling => {
                patch.status = ActiveValue::Set(SubscriptionStatus::Canceling);
                patch.canceled_at = ActiveValue::Set(Some(
                    event
                        .canceled_at_ms
                        .or(existing.canceled_at)
                        .unwrap_or(event.occurred_at_ms),
                ));
            }
            PaymentAction::Uncanceled => {
                patch.status = ActiveValue::Set(SubscriptionStatus::Active);
                patch.canceled_at = ActiveValue::Set(None);
            }
            PaymentAction::Ended => {
                // 终止时周期收到 min(本期结束, 事件时刻)：`canceledAt` 是**申请取消**的时刻，用它截会把已付的时间截掉
                patch.status = ActiveValue::Set(SubscriptionStatus::Ended);
                patch.ended_reason = ActiveValue::Set(Some(if existing.status == SubscriptionStatus::PastDue {
                    EndedReason::PastDue
                } else {
                    EndedReason::Canceled
                }));
                patch.current_period_end = ActiveValue::Set(existing.current_period_end.min(event.occurred_at_ms));
            }
            _ => return None,
        }
        Some(patch)
    }

    // ─── 工具 ───────────────────────────────────────────────────────────────

    /// 事件带的周期与标价（有才改）。
    fn period_patch(event: &PaymentEvent) -> t_subscriptions::ActiveModel {
        let mut patch = t_subscriptions::ActiveModel::default();
        if let Some(start) = event.period_start_ms {
            patch.current_period_start = ActiveValue::Set(start);
        }
        if let Some(end) = event.period_end_ms {
            patch.current_period_end = ActiveValue::Set(end);
        }
        if event.currency.is_some() {
            patch.currency = ActiveValue::Set(event.currency.clone());
        }
        if event.amount.is_some() {
            patch.amount = ActiveValue::Set(event.amount.clone());
        }
        patch
    }

    async fn checkout_of(&self, event: &PaymentEvent) -> anyhow::Result<Option<t_checkouts::Model>> {
        match event.checkout_id {
            Some(id) => self.checkouts.find(id).await,
            None => Ok(None),
        }
    }

    /// 归属用户：本站结账单 > 已有订阅行 > 事件带的买家标识（后者是我们自己传出去的值，但没经过库核实）。
    async fn user_of(&self, event: &PaymentEvent, checkout: Option<&t_checkouts::Model>) -> anyhow::Result<Option<i64>> {
        if let Some(checkout) = checkout {
            return Ok(Some(checkout.user_id));
        }
        if let Some(order_id) = event.external_order_id.as_deref()
            && let Some(row) = self.subscriptions.by_external(order_id).await?
        {
            return Ok(Some(row.user_id));
        }
        Ok(event.user_id)
    }

    /// 商品 metadata 的价格代码优先（换方案时订单 metadata 是结账那一刻写的），退回结账单上的。
    fn price_of(event: &PaymentEvent, checkout: Option<&t_checkouts::Model>) -> Option<Price> {
        event
            .price_code
            .as_deref()
            .and_then(PlanCatalog::price)
            .or_else(|| checkout.and_then(|checkout| PlanCatalog::price(&checkout.price_code)))
    }

    /// 换方案的原订阅：结账单上记着的那份。
    async fn change_origin_of(&self, checkout: Option<&t_checkouts::Model>) -> anyhow::Result<Option<t_subscriptions::Model>> {
        match checkout.and_then(|checkout| checkout.origin_subscription_id) {
            Some(id) => self.subscriptions.find(id).await,
            None => Ok(None),
        }
    }

    /// 找不到对应订阅：一小时内多半是乱序（开通事件还没到），回 500 等重投；更早的转人工。
    fn orphan(&self, event: &PaymentEvent) -> anyhow::Result<Applied> {
        let age = Utc::now().timestamp_millis() - event.occurred_at_ms;
        if age < SubscriptionPolicy::ORPHAN_EVENT_MS {
            bail!("{} 找不到对应的订阅或用户，等开通事件后重投", event.event_type);
        }
        Ok(Applied::manual(
            event.user_id,
            format!("{} 找不到对应的订阅或用户（已超过 1 小时），需人工核对", event.event_type),
        ))
    }

    /// 在渠道取消重复的新单；失败不抛（人工退款时一并处理），返回给人看的说明。
    async fn cancel_quietly(&self, order_id: &str) -> String {
        let Some(gateway) = &self.gateway else {
            return "支付渠道未配置，未能在渠道取消新单".to_owned();
        };
        // 失败细节 gateway 已记日志
        match gateway.cancel(order_id).await {
            Ok(_) => "已在渠道取消新订单".to_owned(),
            Err(_) => "在渠道取消新订单失败（见日志），需人工取消".to_owned(),
        }
    }
}
