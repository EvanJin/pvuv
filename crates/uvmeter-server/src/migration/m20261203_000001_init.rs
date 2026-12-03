use sea_orm_migration::prelude::*;
use sea_orm_migration::schema::{
    array, big_integer, big_integer_null, integer_null, json_binary_null, small_integer, text, text_null, text_uniq,
    timestamp_with_time_zone,
};

use crate::entity::audit::DbClock;

/// 初始结构：账号、会话、站点、按月分区的事件表。
///
/// 写法照 sea-orm-migration 2.0 官方的 `schema` 模块：列用它的辅助方法（`text` / `text_null` / `big_integer` …，
/// 不带 `_null` 的都是 NOT NULL）；标准字段照官方 `schema::timestamps(t) -> t` 的形态写成 [`Self::with_audit_columns`]
/// —— 官方那个加的是 TIMESTAMP 类型的 `created_at` / `updated_at`，与本项目的毫秒 BIGINT + `deleted_at` 不符，不能直接用。
///
/// 表结构在这里写死，不从实体推导（`Schema::create_table_from_entity`）：迁移是历史快照，
/// 实体以后改了，已发布的迁移不能跟着变。
///
/// 库表规范（2026-12-03 用户逐条定下）：
/// - 每张表 `id BIGINT` 主键，值是应用生成的雪花 ID（`SnowflakeGenerator`），不用自增、不用 UUID；
///   业务键（`site_id`、会话令牌哈希、事件消息 ID）降为唯一列。别的表的 `user_id` 都指向 `t_users.id`。
/// - 每张表都有 `created_at` / `updated_at` / `deleted_at`，Unix 毫秒 BIGINT、NOT NULL；`deleted_at` 默认 0 = 未删除。
/// - 一律软删除，不做物理删除：外键不带 ON DELETE 动作（默认 NO ACTION），真有人手工 DELETE 会直接报错，
///   而不是悄悄连带删掉别的表。
///
/// 约束与索引的名字都带 `t_` 前缀：主键、唯一、CHECK 用 PG 自动生成的 `<表名>_pkey` / `_key` / `_check`（表名已带前缀），
/// 外键与普通索引显式命名。
#[derive(DeriveMigrationName)]
pub struct Migration;

/// 每张表都有的列：主键与三个标准字段（`DeriveIden` 转成 snake_case 列名）。
#[derive(DeriveIden)]
enum Common {
    Id,
    CreatedAt,
    UpdatedAt,
    DeletedAt,
}

/// 账号表。
#[derive(DeriveIden)]
enum TUsers {
    Table,
    GoogleSub,
    Email,
    Name,
    AvatarUrl,
    LastLoginAt,
}

/// 会话表。
#[derive(DeriveIden)]
enum TSessions {
    Table,
    TokenHash,
    UserId,
    ExpiresAt,
}

/// 站点表。
#[derive(DeriveIden)]
enum TSites {
    Table,
    SiteId,
    Name,
    AllowedDomains,
    UserId,
}

/// 事件表。
#[derive(DeriveIden)]
enum TEvents {
    Table,
    Ts,
    EventId,
    SiteId,
    Event,
    VisitorId,
    SessionId,
    UserId,
    Url,
    Hostname,
    Path,
    Referrer,
    UtmSource,
    UtmMedium,
    UtmCampaign,
    UtmTerm,
    UtmContent,
    ClickIdType,
    ClickId,
    Country,
    Region,
    City,
    Timezone,
    Asn,
    AsOrganization,
    Colo,
    HttpProtocol,
    TlsVersion,
    UserAgent,
    IpHash,
    IpPrefixHash,
    ScreenWidth,
    ScreenHeight,
    Lang,
    DurationMs,
    Props,
    BotScore,
    Verdict,
    BotFlags,
    ScoreStage,
}

#[async_trait::async_trait]
impl MigrationTrait for Migration {
    async fn up(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        self.create_users(manager).await?;
        self.create_sessions(manager).await?;
        self.create_sites(manager).await?;
        self.create_events(manager).await
    }
}

impl Migration {
    /// 兜底分区名：分区维护失效时事件不至于写失败。
    /// 注意：默认分区里一旦有某月的数据，再建该月分区会失败，需要人工搬迁，所以维护任务必须提前建分区。
    const EVENTS_DEFAULT_PARTITION: &'static str = "t_events_default";

    async fn create_users(&self, manager: &SchemaManager<'_>) -> Result<(), DbErr> {
        let table = Table::create()
            .table(TUsers::Table)
            .col(big_integer(Common::Id).primary_key())
            // 唯一约束含已软删除的账号：被删的账号不会因再次登录而另建新号
            .col(text_uniq(TUsers::GoogleSub))
            .col(text(TUsers::Email))
            .col(text_null(TUsers::Name))
            .col(text_null(TUsers::AvatarUrl))
            .col(Self::now_ms(TUsers::LastLoginAt))
            .take();
        manager.create_table(Self::with_audit_columns(table)).await?;
        // 按邮箱找人不区分大小写（`make seed` 按邮箱认领站点）
        manager
            .create_index(
                Index::create()
                    .name("t_users_email_idx")
                    .table(TUsers::Table)
                    .col(Func::lower(Expr::col(TUsers::Email)))
                    .take(),
            )
            .await
    }

    async fn create_sessions(&self, manager: &SchemaManager<'_>) -> Result<(), DbErr> {
        let table = Table::create()
            .table(TSessions::Table)
            .col(big_integer(Common::Id).primary_key())
            .col(text_uniq(TSessions::TokenHash))
            .col(big_integer(TSessions::UserId))
            // 过期时刻，Unix 毫秒
            .col(big_integer(TSessions::ExpiresAt))
            .foreign_key(
                ForeignKey::create()
                    .name("t_sessions_user_id_fkey")
                    .from(TSessions::Table, TSessions::UserId)
                    .to(TUsers::Table, Common::Id),
            )
            .take();
        manager.create_table(Self::with_audit_columns(table)).await?;
        manager
            .create_index(
                Index::create()
                    .name("t_sessions_user_idx")
                    .table(TSessions::Table)
                    .col(TSessions::UserId)
                    .take(),
            )
            .await
    }

    async fn create_sites(&self, manager: &SchemaManager<'_>) -> Result<(), DbErr> {
        let table = Table::create()
            .table(TSites::Table)
            .col(big_integer(Common::Id).primary_key())
            // 唯一约束含已删除的站点：删掉的 ID 不再发给别人
            .col(text_uniq(TSites::SiteId))
            .col(text(TSites::Name))
            // 空数组默认值要带类型，否则 PG 推断不出元素类型
            .col(array(TSites::AllowedDomains, ColumnType::Text).default(Expr::cust("'{}'::text[]")))
            .col(big_integer(TSites::UserId))
            // 站点 ID 是嵌在别人页面里的公开标识：库里兜底保证格式，防手工数据混进非法值
            .check(Expr::col(TSites::SiteId).binary(BinOper::Custom("~"), "^[A-Za-z0-9]{8}$"))
            .foreign_key(
                ForeignKey::create()
                    .name("t_sites_user_id_fkey")
                    .from(TSites::Table, TSites::UserId)
                    .to(TUsers::Table, Common::Id),
            )
            .take();
        manager.create_table(Self::with_audit_columns(table)).await?;
        manager
            .create_index(
                Index::create()
                    .name("t_sites_user_idx")
                    .table(TSites::Table)
                    .col(TSites::UserId)
                    .take(),
            )
            .await
    }

    /// 事件原始表，按 `ts` 月分区。
    ///
    /// 参考实现在 D1 上手工按月分表；这里用 PostgreSQL 原生分区：保留期清理直接 DROP 整个月分区，
    /// 比 DELETE 快几个数量级且不留膨胀。各月分区由 `EventPartitionMaintainer` 提前创建，这里只建兜底分区。
    async fn create_events(&self, manager: &SchemaManager<'_>) -> Result<(), DbErr> {
        let table = Table::create()
            .table(TEvents::Table)
            .col(big_integer(Common::Id))
            // 边缘接收时间；分区键，月分区按日期边界划，所以保持 TIMESTAMPTZ
            .col(timestamp_with_time_zone(TEvents::Ts))
            .col(text(TEvents::EventId))
            .col(text(TEvents::SiteId))
            .col(text(TEvents::Event))
            .col(text(TEvents::VisitorId))
            .col(text(TEvents::SessionId))
            // 访客侧的用户标识（SDK `identify()`），不是 t_users.id，不建外键
            .col(text_null(TEvents::UserId))
            .col(text(TEvents::Url))
            .col(text(TEvents::Hostname))
            .col(text(TEvents::Path))
            .col(text_null(TEvents::Referrer))
            .col(text_null(TEvents::UtmSource))
            .col(text_null(TEvents::UtmMedium))
            .col(text_null(TEvents::UtmCampaign))
            .col(text_null(TEvents::UtmTerm))
            .col(text_null(TEvents::UtmContent))
            .col(text_null(TEvents::ClickIdType))
            .col(text_null(TEvents::ClickId))
            .col(text_null(TEvents::Country))
            .col(text_null(TEvents::Region))
            .col(text_null(TEvents::City))
            .col(text_null(TEvents::Timezone))
            .col(big_integer_null(TEvents::Asn))
            .col(text_null(TEvents::AsOrganization))
            .col(text_null(TEvents::Colo))
            .col(text_null(TEvents::HttpProtocol))
            .col(text_null(TEvents::TlsVersion))
            .col(text_null(TEvents::UserAgent))
            .col(text(TEvents::IpHash))
            .col(text(TEvents::IpPrefixHash))
            .col(integer_null(TEvents::ScreenWidth))
            .col(integer_null(TEvents::ScreenHeight))
            .col(text_null(TEvents::Lang))
            .col(big_integer_null(TEvents::DurationMs))
            .col(json_binary_null(TEvents::Props))
            .col(small_integer(TEvents::BotScore))
            .col(text(TEvents::Verdict))
            // 位图是 u32，用 BIGINT 存，避免最高位落到 INTEGER 的符号位上
            .col(big_integer(TEvents::BotFlags))
            .col(text(TEvents::ScoreStage))
            // 分区表的主键、唯一约束都必须包含分区键
            .primary_key(Index::create().col(Common::Id).col(TEvents::Ts))
            .partition_by_range([TEvents::Ts])
            .take();
        // created_at 是入库时间，与 ts（边缘接收时间）之差就是队列积压
        manager.create_table(Self::with_audit_columns(table)).await?;
        // 消息重投的幂等键：消费端 ON CONFLICT (event_id, ts) DO NOTHING
        manager
            .create_index(
                Index::create()
                    .name("t_events_event_id_ts_key")
                    .table(TEvents::Table)
                    .col(TEvents::EventId)
                    .col(TEvents::Ts)
                    .unique()
                    .take(),
            )
            .await?;
        // PARTITION OF … DEFAULT：sea-query 的分区取值（values_in / values_from_to …）没有 DEFAULT 这一种，
        // 官方留的口子是 `extra`，原样拼在语句末尾
        manager
            .create_table(
                Table::create()
                    .table(Self::EVENTS_DEFAULT_PARTITION)
                    .partition_of(TEvents::Table)
                    .extra("DEFAULT")
                    .take(),
            )
            .await?;
        // 看板主查询：按站点 + 事件类型 + 时间范围
        manager
            .create_index(
                Index::create()
                    .name("t_events_site_event_ts_idx")
                    .table(TEvents::Table)
                    .col(TEvents::SiteId)
                    .col(TEvents::Event)
                    .col(TEvents::Ts)
                    .take(),
            )
            .await
    }

    /// 加三个标准字段（照官方 `schema::timestamps` 的签名）：`created_at` / `updated_at` 默认库里当前毫秒，
    /// `deleted_at` 默认 0 = 未删除。
    fn with_audit_columns(mut table: TableCreateStatement) -> TableCreateStatement {
        table
            .col(Self::now_ms(Common::CreatedAt))
            .col(Self::now_ms(Common::UpdatedAt))
            .col(big_integer(Common::DeletedAt).default(0))
            .take()
    }

    /// `BIGINT NOT NULL DEFAULT <库里当前毫秒>`。
    fn now_ms<T: IntoIden>(column: T) -> ColumnDef {
        big_integer(column).default(DbClock::now_ms()).take()
    }
}
