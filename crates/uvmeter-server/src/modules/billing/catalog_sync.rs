use std::collections::HashMap;

use anyhow::{Context, bail};
use serde::Deserialize;
use serde_json::{Value, json};
use tracing::{info, warn};
use uvmeter_infra::waffo::WaffoEnvironment;

use crate::modules::billing::catalog::{BillingInterval, PlanCatalog, Price};
use crate::modules::billing::gateway::WaffoGateway;
use crate::modules::billing::price_repository::PriceRepository;

/// `uvmeter waffo-catalog`：把 [`PlanCatalog`] 的六个付费价格同步成 Waffo 店铺里的订阅商品（照 meme 的 `scripts/waffo-catalog.ts`）。
///
/// - 默认只读：列出要建 / 要改的商品、分组与回调地址，什么都不写；
/// - `--apply`：按 metadata 的 `price_code` 认商品（重跑不会重复建）—— 缺的建、名称描述价格变了的改（渠道生成新版本，已有订阅留在原版本）、
///   停用的启用；改过的读回核对，都对上才把商品 id 写进 `t_prices`；测试环境还会建或改订阅分组（六个商品一组，关掉试用共享与门户自助换方案
///   —— 换方案只走本站结账，才能按 `PlanChangePolicy` 定生效时间）；给了 `--webhook-url` 时登记或更新回调（全部事件）；
/// - `--publish [--yes]`：把测试环境的商品与分组发布到正式环境（商品 id 不变）。不带 `--yes` 只打印。
///
/// 几条护栏照 meme（都是那边踩过的坑）：
/// - **改哪个环境由密钥决定**（Waffo 的 API Key 创建时绑定环境），`UVMETER_WAFFO__ENVIRONMENT` 必须与之一致；
/// - 正式环境**只改已发布过去的商品**：不建商品（商品只能从测试环境 `--publish` 过去），少一个就在写任何东西之前停；不动分组（随发布过去）；
/// - 发布之后两个环境**各改各的**：测试环境改了不会带到正式，正式要用正式密钥再跑一次 `--apply`；
/// - `--publish` 只发布正式环境**还没有的**商品（已发布的再发一次会拿测试那份盖掉正式那份），少一个商品或分组就整批不发（发布不能撤回），
///   发完读回核对 —— 发布接口回 200 不等于正式环境有了。
///
/// **会写 Waffo 与库，属于发布动作，由用户执行**（见 CLAUDE.md「正式发布由用户执行」）。步骤见 `DEPLOY.md` 4b。
pub struct WaffoCatalogSync {
    gateway: WaffoGateway,
    prices: PriceRepository,
}

/// 命令行开关。
#[derive(Debug, Clone)]
pub struct CatalogSyncOptions {
    pub apply: bool,
    pub publish: bool,
    /// 只配合 `--publish`：真的发布（不能撤回）。
    pub yes: bool,
    pub webhook_url: Option<String>,
}

/// 店铺现状（GraphQL；`metadata` 是 JSON **字符串**，`prices` 是 `[{currency, priceInfo{amount}}]` 数组 —— 与 REST 的形状不同）。
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Snapshot {
    #[serde(default)]
    subscription_products: Vec<RemoteProduct>,
    #[serde(default)]
    subscription_product_groups: Vec<RemoteGroup>,
    #[serde(default)]
    store: Option<RemoteStore>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RemoteProduct {
    id: String,
    #[serde(default)]
    name: String,
    #[serde(default)]
    description: Option<String>,
    #[serde(default)]
    status: Option<String>,
    #[serde(default)]
    metadata: Option<String>,
    #[serde(default)]
    prices: Vec<RemotePrice>,
    /// 已发布到正式环境（用测试密钥读才有意义）。
    #[serde(default)]
    has_prod_version: bool,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RemotePrice {
    currency: String,
    #[serde(default)]
    price_info: Option<RemotePriceInfo>,
}

#[derive(Debug, Deserialize)]
struct RemotePriceInfo {
    #[serde(default)]
    amount: Option<Value>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RemoteGroup {
    id: String,
    name: String,
    #[serde(default)]
    product_ids: Vec<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RemoteStore {
    #[serde(default)]
    store_webhooks: Vec<RemoteWebhook>,
}

#[derive(Debug, Deserialize)]
struct RemoteWebhook {
    id: String,
    url: String,
}

/// 建商品 / 分组的返回里只要 id。
#[derive(Debug, Deserialize)]
struct Created {
    id: String,
}

/// 一个价格同步后的结果。
#[derive(Debug)]
struct SyncedProduct {
    code: &'static str,
    id: String,
    /// 这次改了内容（要读回核对）。
    updated: bool,
}

impl WaffoCatalogSync {
    const GROUP_NAME: &'static str = "Uvmeter plans";
    const ACTIVE: &'static str = "active";
    /// 回调订阅全部事件（不处理的也订上，只记流水，排查时看得到）。
    const WEBHOOK_EVENTS: [&'static str; 14] = [
        "order.completed",
        "subscription.activated",
        "subscription.payment_succeeded",
        "subscription.renewed",
        "subscription.recovered",
        "subscription.plan_changed",
        "subscription.plan_change_scheduled",
        "subscription.plan_change_failed",
        "subscription.canceling",
        "subscription.uncanceled",
        "subscription.canceled",
        "subscription.past_due",
        "refund.succeeded",
        "refund.failed",
    ];
    const SNAPSHOT_QUERY: &'static str = "query ($storeId: String!) {
        subscriptionProducts(storeId: $storeId, limit: 100) {
            id name description status metadata hasProdVersion prices { currency priceInfo { amount } }
        }
        subscriptionProductGroups(storeId: $storeId, limit: 100) { id name productIds }
        store(id: $storeId) { storeWebhooks { id url } }
    }";

    pub fn new(gateway: WaffoGateway, prices: PriceRepository) -> Self {
        Self { gateway, prices }
    }

    pub async fn run(&self, options: &CatalogSyncOptions) -> anyhow::Result<()> {
        let client = self.gateway.client();
        let prod = client.environment() == WaffoEnvironment::Prod;
        info!(environment = client.environment().as_str(), store_id = client.store_id(), apply = options.apply, "waffo catalog sync");
        let snapshot = self.snapshot().await?;

        if options.publish {
            // 发布是「把测试环境的商品推到正式」，只有测试密钥读得到那批商品；用正式密钥会对空列表「发布」并照样报成功（meme 2026-10-23）
            if prod {
                bail!("--publish must run with the TEST api key (UVMETER_WAFFO__ENVIRONMENT=test); the prod key cannot see the products to publish");
            }
            return self.publish(&snapshot, options.yes).await;
        }

        // 先全部认出来再写：正式环境少了商品（还没发布）要在写任何一个之前就停
        let pairs: Vec<(Price, Option<&RemoteProduct>)> = PlanCatalog::PRICES
            .iter()
            .map(|price| (*price, Self::find_product(&snapshot, price.code)))
            .collect();
        let missing: Vec<&str> = pairs
            .iter()
            .filter(|(_, remote)| remote.is_none())
            .map(|(price, _)| price.code)
            .collect();
        if prod && !missing.is_empty() {
            bail!("prod has no product for {}: products only reach prod via --publish from test", missing.join(", "));
        }

        let mut synced = Vec::new();
        for (price, remote) in pairs {
            if let Some(product) = self.sync_product(price, remote, options.apply).await? {
                synced.push(product);
            }
        }
        if options.apply {
            self.verify(&synced).await?;
            for product in &synced {
                self.prices.upsert(product.code, &product.id).await?;
            }
            info!(count = synced.len(), "t_prices written");
        }

        if prod {
            info!("prod: product group untouched (it reaches prod with --publish)");
        } else {
            let ids: Vec<String> = synced.iter().map(|product| product.id.clone()).collect();
            self.sync_group(&snapshot, &ids, options.apply).await?;
        }
        if let Some(url) = &options.webhook_url {
            self.sync_webhook(&snapshot, url, options.apply).await?;
        }
        if !options.apply {
            info!("dry run: nothing written. Re-run with --apply to create / update products and write t_prices");
        }
        Ok(())
    }

    async fn snapshot(&self) -> anyhow::Result<Snapshot> {
        let client = self.gateway.client();
        client
            .graphql(Self::SNAPSHOT_QUERY, json!({ "storeId": client.store_id() }), true)
            .await
            .context("read waffo catalog")
    }

    fn find_product<'a>(snapshot: &'a Snapshot, code: &str) -> Option<&'a RemoteProduct> {
        snapshot
            .subscription_products
            .iter()
            .find(|product| Self::price_code_of(product).as_deref() == Some(code))
    }

    /// 一个价格：建 / 改 / 启用商品。返回商品 id（只读模式下还没建的为 `None`）。
    async fn sync_product(
        &self,
        price: Price,
        remote: Option<&RemoteProduct>,
        apply: bool,
    ) -> anyhow::Result<Option<SyncedProduct>> {
        let client = self.gateway.client();
        let Some(remote) = remote else {
            info!(price_code = price.code, amount = price.amount_text(), "product missing: create");
            if !apply {
                return Ok(None);
            }
            let mut body = Self::content_of(price);
            body["storeId"] = json!(client.store_id());
            let created: HashMap<String, Created> = client
                .admin_action("/v1/actions/subscription-product/create-product", &body)
                .await?;
            let id = created
                .get("product")
                .map(|product| product.id.clone())
                .context("create-product returned no product id")?;
            info!(price_code = price.code, product_id = %id, "product created");
            return Ok(Some(SyncedProduct {
                code: price.code,
                id,
                updated: false,
            }));
        };

        let differs = Self::differs(remote, price);
        let inactive = remote.status.as_deref() != Some(Self::ACTIVE);
        if !differs && !inactive {
            info!(price_code = price.code, product_id = %remote.id, published = remote.has_prod_version, "product up to date");
        }
        if differs {
            info!(price_code = price.code, product_id = %remote.id, now = %remote.name, "product differs: update (new version)");
            if remote.has_prod_version && client.environment() == WaffoEnvironment::Test {
                warn!(price_code = price.code, "already published: this updates TEST only; re-run with the prod key to update prod");
            }
            if apply {
                let mut body = Self::content_of(price);
                body["id"] = json!(remote.id);
                let _: Value = client
                    .admin_action("/v1/actions/subscription-product/update-product", &body)
                    .await?;
            }
        }
        if inactive {
            info!(price_code = price.code, product_id = %remote.id, status = ?remote.status, "product inactive: activate");
            if apply {
                let body = json!({ "id": remote.id, "status": Self::ACTIVE });
                let _: Value = client
                    .admin_action("/v1/actions/subscription-product/update-status", &body)
                    .await?;
            }
        }
        Ok(Some(SyncedProduct {
            code: price.code,
            id: remote.id.clone(),
            updated: differs && apply,
        }))
    }

    /// 改过的商品重新读一遍，都与目录一致才往库里写：更新接口回成功不等于当前版本变了，
    /// 写了库却没改成，结账页报的价就和价格页对不上。
    async fn verify(&self, synced: &[SyncedProduct]) -> anyhow::Result<()> {
        let updated: Vec<&SyncedProduct> = synced.iter().filter(|product| product.updated).collect();
        if updated.is_empty() {
            return Ok(());
        }
        let after = self.snapshot().await?;
        let stale: Vec<&str> = updated
            .iter()
            .filter(|product| {
                let current = Self::find_product(&after, product.code);
                let expected = PlanCatalog::price(product.code);
                match (current, expected) {
                    (Some(current), Some(expected)) => Self::differs(current, expected),
                    _ => true,
                }
            })
            .map(|product| product.code)
            .collect();
        if !stale.is_empty() {
            bail!("read back after update still differs for {}; t_prices not written", stale.join(", "));
        }
        info!(count = updated.len(), "updated products read back OK");
        Ok(())
    }

    /// 订阅分组：六个商品一组（同组内才能换方案）。只在测试环境建改，正式环境随发布过去。
    async fn sync_group(&self, snapshot: &Snapshot, product_ids: &[String], apply: bool) -> anyhow::Result<()> {
        let rules = json!({ "sharedTrial": false, "selfServicePlanChange": false });
        let client = self.gateway.client();
        let existing = snapshot
            .subscription_product_groups
            .iter()
            .find(|group| group.name == Self::GROUP_NAME);
        let Some(group) = existing else {
            info!(products = product_ids.len(), "product group missing: create");
            if !apply {
                return Ok(());
            }
            let body = json!({
                "storeId": client.store_id(),
                "name": Self::GROUP_NAME,
                "rules": rules,
                "productIds": product_ids,
            });
            let created: HashMap<String, Created> = client
                .admin_action("/v1/actions/subscription-product-group/create-group", &body)
                .await?;
            let id = &created.get("group").context("create-group returned no group id")?.id;
            info!(group_id = %id, "product group created");
            return Ok(());
        };
        info!(group_id = %group.id, before = group.product_ids.len(), after = product_ids.len(), "update product group");
        if apply {
            let body = json!({ "id": group.id, "productIds": product_ids, "rules": rules });
            let _: Value = client
                .admin_action("/v1/actions/subscription-product-group/update-group", &body)
                .await?;
        }
        Ok(())
    }

    /// 回调地址（环境 = 当前密钥的环境；`testMode` 建了就改不了）。同一地址已登记就更新事件列表，否则新加。
    async fn sync_webhook(&self, snapshot: &Snapshot, url: &str, apply: bool) -> anyhow::Result<()> {
        if !url.starts_with("https://") {
            bail!("--webhook-url must be https");
        }
        let client = self.gateway.client();
        let webhooks = snapshot.store.as_ref().map_or(&[][..], |store| &store.store_webhooks[..]);
        for other in webhooks.iter().filter(|webhook| webhook.url != url) {
            warn!(webhook_id = %other.id, url = %other.url, "another webhook is registered on this store; remove it in the Waffo dashboard if it is stale");
        }
        let Some(existing) = webhooks.iter().find(|webhook| webhook.url == url) else {
            info!(%url, "webhook missing: add");
            if apply {
                let body = json!({
                    "storeId": client.store_id(),
                    "channel": "http",
                    "url": url,
                    "events": Self::WEBHOOK_EVENTS,
                    "testMode": client.environment() == WaffoEnvironment::Test,
                });
                let _: Value = client.admin_action("/v1/actions/store/add-webhook", &body).await?;
            }
            return Ok(());
        };
        info!(webhook_id = %existing.id, %url, "update webhook events");
        if apply {
            let body = json!({ "id": existing.id, "url": url, "events": Self::WEBHOOK_EVENTS });
            let _: Value = client.admin_action("/v1/actions/store/update-webhook", &body).await?;
        }
        Ok(())
    }

    /// 测试 → 正式。只发正式环境还没有的商品；少一个商品或分组整批不发（发出去一半时价格页上那几档在正式环境买不了，而发布不能撤回）。
    async fn publish(&self, snapshot: &Snapshot, yes: bool) -> anyhow::Result<()> {
        let client = self.gateway.client();
        let ours: Vec<&RemoteProduct> = PlanCatalog::PRICES
            .iter()
            .filter_map(|price| Self::find_product(snapshot, price.code))
            .collect();
        let missing: Vec<&str> = PlanCatalog::PRICES
            .iter()
            .filter(|price| Self::find_product(snapshot, price.code).is_none())
            .map(|price| price.code)
            .collect();
        let group = snapshot
            .subscription_product_groups
            .iter()
            .find(|group| group.name == Self::GROUP_NAME);
        let Some(group) = group.filter(|_| missing.is_empty()) else {
            bail!(
                "test store is missing {}{}: run --apply first",
                missing.join(", "),
                if group.is_none() { " + product group" } else { "" }
            );
        };

        let pending: Vec<&RemoteProduct> = ours.iter().copied().filter(|product| !product.has_prod_version).collect();
        for product in &ours {
            let state = if product.has_prod_version { "already in prod, skip" } else { "to publish" };
            info!(product_id = %product.id, name = %product.name, state, "publish plan");
        }
        info!(group_id = %group.id, "group publishes with the products");
        if pending.is_empty() {
            info!("nothing to publish");
            return Ok(());
        }
        if !yes {
            info!("preview only: add --yes to publish (publishing cannot be undone)");
            return Ok(());
        }

        for product in &pending {
            let _: Value = client
                .admin_action("/v1/actions/subscription-product/publish-product", &json!({ "id": product.id }))
                .await?;
        }
        let _: Value = client
            .admin_action("/v1/actions/subscription-product-group/publish-group", &json!({ "id": group.id }))
            .await?;

        let after = self.snapshot().await?;
        let unpublished: Vec<&str> = pending
            .iter()
            .filter(|product| {
                !after
                    .subscription_products
                    .iter()
                    .any(|row| row.id == product.id && row.has_prod_version)
            })
            .map(|product| product.id.as_str())
            .collect();
        if !unpublished.is_empty() {
            bail!("read back after publish: still no prod version for {}", unpublished.join(", "));
        }
        info!(count = pending.len(), "published to prod and read back OK. Next: run --apply with the PROD key against the prod database (writes t_prices; add --webhook-url to register the prod webhook)");
        Ok(())
    }

    /// 商品内容（建与改共用）。不含税标价（`taxIncluded: false`，Waffo 按买家所在地加税）、税类 SaaS；没有试用、
    /// 商品级 `successUrl` 为空（每次结账各自带）；metadata 整份替换，只放 `price_code`。
    /// 价格表的键是常量，`json!` 宏的键位只收字面量或表达式括起来，这里两张表手建 `Map` 更直白。
    fn content_of(price: Price) -> Value {
        let plan = price.plan();
        let (period, label) = match price.interval {
            BillingInterval::Month => ("monthly", "monthly"),
            BillingInterval::Year => ("yearly", "yearly"),
        };
        let mut metadata = serde_json::Map::new();
        metadata.insert(WaffoGateway::PRICE_CODE_KEY.to_owned(), json!(price.code));
        let mut prices = serde_json::Map::new();
        prices.insert(
            WaffoGateway::CURRENCY.to_owned(),
            json!({ "amount": price.amount_text(), "taxIncluded": false, "taxCategory": "saas" }),
        );
        json!({
            "name": format!("Uvmeter {} ({label})", plan.name),
            "description": format!(
                "Web analytics with bot filtering: {} human pageviews a month across up to {} sites. Billed {label}.",
                Self::thousands(plan.pageviews),
                plan.sites
            ),
            "billingPeriod": period,
            "prices": Value::Object(prices),
            "successUrl": null,
            "metadata": Value::Object(metadata),
        })
    }

    /// 名称、描述或美元价与目录不一致。
    fn differs(remote: &RemoteProduct, price: Price) -> bool {
        let content = Self::content_of(price);
        let usd = remote
            .prices
            .iter()
            .find(|entry| entry.currency == WaffoGateway::CURRENCY)
            .and_then(|entry| entry.price_info.as_ref())
            .and_then(|info| info.amount.as_ref())
            .and_then(|amount| match amount {
                Value::String(text) => text.parse::<f64>().ok(),
                Value::Number(number) => number.as_f64(),
                _ => None,
            });
        remote.name != content["name"]
            || remote.description.as_deref() != content["description"].as_str()
            || usd != Some(f64::from(price.amount_usd()))
    }

    /// metadata（JSON 字符串）里的 `price_code`；解析不了当没有（不是本命令建的商品，不碰）。
    fn price_code_of(product: &RemoteProduct) -> Option<String> {
        let parsed: Value = serde_json::from_str(product.metadata.as_deref()?).ok()?;
        parsed.get(WaffoGateway::PRICE_CODE_KEY)?.as_str().map(str::to_owned)
    }

    /// `100000` → `100,000`。
    fn thousands(value: u64) -> String {
        let digits = value.to_string();
        let mut out = String::new();
        for (index, digit) in digits.chars().enumerate() {
            if index > 0 && (digits.len() - index).is_multiple_of(3) {
                out.push(',');
            }
            out.push(digit);
        }
        out
    }
}
