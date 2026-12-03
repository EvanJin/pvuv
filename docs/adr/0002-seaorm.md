# ADR 0002 · 数据访问改用 SeaORM 2.0，统一库表规范

- 日期：2026-12-03
- 状态：已采纳（已落地）
- 取代：ADR 0001 中「存储：PostgreSQL + sqlx 0.9（不上 ORM）」一行，以及其中关于 `AssertSqlSafe` 的注意事项 5。PostgreSQL 与按月分区不变。

## 背景

骨架阶段按 ADR 0001 用 sqlx 手写 SQL：repository 里是字符串拼的 SQL，迁移是 `migrations/postgres/*.sql`。产品负责人 2026-12-03 决定：

- 数据库访问换成 SeaORM 2.0，**统计查询也用查询构造器**，不写 SQL 字符串；
- 一个实体一个 repository 文件；
- 统一库表规范（见下）。

当时产品没上线、没有线上库，可以直接合并迁移、重建本地库。

## 结论

| 项 | 做法 |
|---|---|
| 版本 | `sea-orm` / `sea-orm-migration` **2.0.4**，底层 SQL 构造器是 **sea-query 1.0.2**，驱动仍是 sqlx 0.9（`sqlx-postgres`）。 |
| 实体 | `crates/uvmeter-server/src/entity/`，一张表一个文件，文件名 = 表名。用 2.0 的 `#[sea_orm::model]` 写法（`HasMany` / `BelongsTo`）。 |
| Repository | 一个实体一个文件：`auth/user_repository.rs`、`auth/session_repository.rs`、`site/site_repository.rs`、`event/event_repository.rs`。统计 `stats/stats_repository.rs` 不对应单表，是对 `t_events` 的只读聚合。 |
| 统计查询 | sea-query 构造器 + `FromQueryResult`。行为与改造前逐字节一致（6 个接口 × 3 个时间段的响应对比过）。 |
| 迁移 | `crates/uvmeter-server/src/migration/`（sea-orm-migration），编进二进制，`uvmeter migrate` 执行；执行记录表 `t_seaql_migrations`。原 0001–0003 三个 SQL 迁移合成 `m20261203_000001_init`，`migrations/` 目录删除。列用官方 `sea_orm_migration::schema` 的辅助方法。 |
| 雪花 ID | `infra/snowflake.rs`：41 位毫秒（纪元 2026-01-01）+ 10 位机器号 + 12 位序列。机器号由 `/etc/machine-id` + 主机名哈希得到，不用配置。 |

### 库表规范

1. 每张表 `id BIGINT` 主键，值是应用生成的雪花 ID。不用自增，不用 UUID。
2. 业务键降为唯一列：`site_id`、`token_hash`，以及事件表的 `(event_id, ts)`。
3. 别的表的 `user_id` 都指向 `t_users.id`。例外是 `t_events.user_id`：它是站长经 SDK `identify()` 传的访客侧标识，名字跟上报字段对应，不是外键。
4. 每张表都有 `created_at` / `updated_at` / `deleted_at`，都是 **Unix 毫秒 BIGINT、NOT NULL**，取数据库时钟。
5. `deleted_at` 默认 **0 = 未删除**，删除时写删除时刻的毫秒数。
6. **一律软删除，不做物理删除**：
   - 读取都过滤 `deleted_at = 0`，登出也是软删除会话；
   - 外键不带 ON DELETE 动作；
   - 判活、软删、刷新 `updated_at` 统一走 `entity/audit.rs` 的 `AuditedEntity`。
7. **接口上的雪花 ID 一律是字符串**（`SnowflakeId` 序列化成字符串）：它超过 2^53，JS 的 Number 装不下。站点对外只认 `site_id`，库内 `id` 不出现在接口上。
8. 时间戳在接口上仍是 ISO 字符串，例如站点的 `created_at`，前端契约不变。

## 后果与注意事项

1. **GROUP BY 不能重复写含绑定参数的表达式**。构造器把字面量都变成 `$n`，SELECT 与 GROUP BY 里是两个不同的参数，PG 认不出是同一个表达式。凡是按「算出来的值」分组的，都先在一层 CTE 里算成普通列再分组，见 `StatsRepository` 的类型注释。
2. **唯一约束含已软删除的行**：
   - 删掉的 `site_id` 不会再发出去；
   - 被删账号用同一个 Google 账号登录不复活，也不另建新号，返回 `ERR_AUTH_ACCOUNT_DELETED`。
3. **机器号哈希可能撞**：10 位只有 1024 个号，同时运行 n 个进程时撞号概率约 n²/2048。撞号的两个进程同一毫秒发号才会重复，插入会因主键冲突报错，不会悄悄写错。
4. **sea-query 的分区取值没有 `DEFAULT`**：默认分区用 `TableCreateStatement::extra("DEFAULT")` 拼在语句末尾。
5. `ColumnTrait::gt` 只收值，与库里的「现在」比较要用 `sea_query::ExprTrait::gt`。不要整体导入 `ExprTrait`，它和 `ColumnTrait` 的 `eq` / `gt` 同名。
