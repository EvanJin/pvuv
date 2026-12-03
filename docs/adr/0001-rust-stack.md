# ADR 0001 · Rust 技术栈选型

- 日期：2026-12-02
- 状态：已采纳（骨架已落地）
- 参考实现：[qiayue/pvuv.ai](https://github.com/qiayue/pvuv.ai)（TS，全部跑在 Cloudflare 上：Workers + D1 + Queues + KV + Cron，不用任何外部数据库）

## 背景

功能对齐 pvuv.ai：多站点 PV/UV、来源/UTM、会话与停留、自定义事件与漏斗、三层虚假流量识别（实时 → 会话 → 每日批量）、广告防护快速判定 `/v`、只读 API / MCP / CLI、AI 报告。

部署形态定为**混合**：
- **边缘**：Cloudflare Worker 负责上报接入。这样能直接读 `request.cf`（地理、ASN、TLS/HTTP 协议），不用自己维护 MaxMind，也能在边缘就近快速返回 `/v` 判定。
- **源站**：自建的 Rust 服务负责消费、存储、查询、批量分析。

控制台用单独的 TanStack Start 前端，Rust 只提供 API。

## 结论

| 层 | 选型 | 理由 |
|---|---|---|
| 边缘 Worker | **workers-rs**（`worker` 0.9 + `worker-build`） | 实时打分要在 `/in` 跑一次、在 `/v` 再跑一次，源站消费时也要用。只有边缘也写 Rust，打分引擎才能只写一份（见 `uvmeter-core`）。用 TS 写边缘就得维护两份打分逻辑。 |
| 共享核心 | **`uvmeter-core` crate**（可编译到 wasm，不依赖 IO 和 tokio） | 放上报格式定义、`BotFlags`、`Verdict`、打分器、ASN 与爬虫分类、URL/UTM 解析。边缘和源站共用同一份。 |
| 边缘 → 源站 | **Cloudflare Queues + HTTP pull consumer** | 和参考实现一样用 Queue 削峰。区别是改由源站主动拉取并 ack：源站宕机或发版时，事件留在队列保留期内，不会丢。不需要给源站开公网入口。 |
| 源站 Web 框架 | **axum 0.8** + tokio 1.x + tower-http 0.7 | 由 tokio 团队维护，用的是 tower 中间件生态，是社区主流。handler 可以写成结构体的关联函数，满足「不写自由函数」的规范。 |
| 存储 | **PostgreSQL** + **sqlx 0.9**（不上 ORM）。**2026-12-03 起数据访问改为 SeaORM 2.0，见 [ADR 0002](0002-seaorm.md)**；PostgreSQL 与按月分区不变 | 站点、令牌等业务数据和事件原始表都放在 PostgreSQL。<br>· 事件表用原生按月分区（`PARTITION BY RANGE (ts)`），分区由源站提前创建<br>· 保留期清理直接 DROP 整个月的分区<br>· 统计查询都是手写聚合 SQL，ORM 帮不上什么忙 |
| KV 同步 | **reqwest 0.13** 调 Cloudflare REST API（与队列拉取共用 `CloudflareApiClient`） | 站点配置变更和批量分析的改判结果，写回边缘 KV，形成 `/v` 闭环（和参考实现一致）。 |
| 进程形态 | 单个二进制 `uvmeter`，用 **clap 4** 子命令 `serve` / `consume` / `migrate` / `all` | 小规模部署跑 `all` 一个进程即可；量大时各角色各自扩缩容。迁移单独作为发版步骤执行，不在服务启动时自动跑。 |
| 配置 | **config 0.15**（TOML + `UVMETER_*` 环境变量覆盖） | 对齐参考实现的 `config.example.toml` / `config.local.toml` 私有调参模式。没选 figment，它从 2024 年起就没再更新。 |
| 错误 / 日志 | thiserror 2 + anyhow + tracing | 常规组合。 |
| 后续再接 | tokio-cron-scheduler（每日分析）、oauth2 + hmac（控制台登录与 API 令牌）、utoipa（OpenAPI，见下方约束）、uaparser（UA 解析，放在源站） | 第一步骨架用不到，用到时再加依赖。 |

### 为什么暂不上 ClickHouse

参考实现没有用 ClickHouse。初版 ADR 提议过 PostgreSQL + ClickHouse，但这会多一个要运维的组件。决定先只用 PostgreSQL，`EventStore` 做成 trait。等事件量上来（每天千万级以上）或需要大量即席分析时，再新增一个 ClickHouse 实现，消费循环和上层代码不用动。

## 不选什么

- **actix-web**：性能和 axum 差不多，但中间件生态不走 tower，和 tower-http、tokio 生态的衔接不如 axum 顺。
- **loco-rs**：Rails 式全家桶，自带 sea-orm 和项目结构约定。本项目重心是边缘 + 分析 SQL，用不上它那套约定。
- **sea-orm / diesel**：核心是聚合查询，ORM 的抽象收益不抵成本。
- **继续用 D1**：单库容量限制正是参考实现不得不手工按月分表、靠 rollup cron 维持的原因。
- **边缘用 TS**：打分引擎会被迫写两份，违反「复用优先」。

## 编码规范落到 Rust 上

- **不写自由函数**：逻辑放进 `impl`。axum handler 写成 `StatsController::overview` 这样的关联函数。例外只有框架强制的入口：`main`，以及 workers-rs 的 `#[event(...)]`。
  - 机械门禁：`sg scan`（`rules/no-free-function.yml`）。
- **线上（wire）字段一律 snake_case**：枚举加 `#[serde(rename_all = "snake_case")]`。
  - 偏离参考实现的地方：参考 SDK 上报用 `s`/`e`/`u`/`vid` 这类短键，前端信号字段名还混淆成 `x1`/`x2`。本项目改用完整的 snake_case 字段名。本项目没有存量线上数据，不存在兼容负担；而且项目开源，混淆挡不住读代码的人。
- **DI 规范的对应做法**：各域的 `mod.rs` 只声明子模块，需要路由的域提供 `XxxModule::router()`。跨域引用按完整路径直接引入，所有依赖在 `app.rs` 里手动组装。
- **门禁**：
  - `cargo clippy --workspace --exclude uvmeter-edge -- -D warnings`
  - `cargo clippy -p uvmeter-edge --target wasm32-unknown-unknown -- -D warnings`
  - `cargo build --release -p uvmeter-server`
  - `worker-build --release`（在 `crates/uvmeter-edge` 目录执行）
  - `sg scan`
  - 不做 TDD。

## 实现中发现的约束（必须保留）

1. **bitflags 不开 serde feature**：开了它会把位图序列化成 `"WEBDRIVER | HONEYPOT"` 文本。`BotFlags` 经 `u32` 中转序列化成整数，并且保留未知位（`from_bits_retain`）。原因是边缘可能先于源站认识新的信号位，源站不能把这些位丢掉。
2. **utoipa 的 `#[utoipa::path]` 不能用在 impl 方法上**：这个宏会在函数旁边生成 trait impl，放进 `impl` 块里就编不过。接 OpenAPI 时在 `http/openapi.rs` 里用 builder 集中登记路径，不要为了用这个宏把 handler 改回自由函数。
3. **队列 pull 返回的消息体**：文档说 json 类型的消息会 base64 编码，但文档示例给的是明文。消费端先按 base64 解，失败再按原文处理（`PulledMessage::payload`）。
4. **队列消息契约 `QueuedEvent.schema_version`**：消费端遇到比自己新的版本时，拒绝且不 ack。因此发版顺序必须是：先发源站，再发边缘。
5. ~~**sqlx 0.9 的动态 SQL** 必须包一层 `AssertSqlSafe`。~~ 已被 [ADR 0002](0002-seaorm.md) 取代：不再手写 SQL，分区 DDL 也走 sea-query 构造器。

## 目录结构

```
Cargo.toml                 # workspace，edition 2024
crates/uvmeter-core/          # wire/、score/、classify/、page/（可编译到 wasm）
crates/uvmeter-edge/          # workers-rs：POST /in → 校验 + Origin 白名单 + cf 补全 + IP HMAC + 实时打分 → Queue
crates/uvmeter-infra/         # 与业务无关的基建（2026-12-04 从 server 的 infra/ 拆出）：cloudflare/（API、KV、队列拉取）、google、snowflake、shutdown、waffo/（签名、客户端、回调验签）
                              # 判据：不认识任何业务表与业务规则、只跟外部服务或运行时打交道的进这里；认识业务的（如 billing 的 WaffoGateway）留在 server
crates/uvmeter-server/        # 二进制 uvmeter：app.rs（组装根）、cli.rs、config.rs、infra/postgres（跑业务迁移，留在 server）、http/、modules/{auth,billing,event,site,stats}
crates/uvmeter-server/src/{entity,migration}/   # SeaORM 实体与迁移（ADR 0002；原 migrations/postgres/ 已删除）
fixtures/                  # 本地消费用的 QueuedEvent jsonl
docker-compose.yml         # 本地 PostgreSQL（端口 54329）
sgconfig.yml + rules/      # ast-grep 门禁
```

## 隐私

IP 在边缘就做 HMAC 截断哈希（密钥用 Worker Secret），明文 IP 不出边缘、不进队列，也不落源站。
