use sea_orm::sea_query::Expr;
use sea_orm::{ColumnTrait, EntityTrait, QueryFilter, UpdateMany};

/// 各表共有的三个标准字段：`created_at` / `updated_at` / `deleted_at`，都是 **Unix 毫秒 BIGINT、NOT NULL**
/// （2026-12-03 用户定：「deleted_at 默认 0，表示未删除，删除时把该字段更新为删除时的时间戳」「不用 null」）。
///
/// **一律软删除，不做物理删除**：删除 = 把 `deleted_at` 写成删除时刻；所有读取都要带上 [`AuditedEntity::alive`]。
/// 判活、软删、刷新 `updated_at` 三件事只在这里定义一次，repository 不各写一遍，免得哪处漏了过滤、把删掉的数据又读出来。
///
/// 插入时 `created_at` / `updated_at` 靠库的默认值（[`DbClock::now_ms`]）；更新时调用方经 [`AuditedEntity::touched`] 刷新。
/// 不用 `ActiveModelBehavior::before_save` 钩子：`update_many` 与 `ON CONFLICT DO UPDATE` 都不走钩子，靠它会漏。
pub trait AuditedEntity: EntityTrait {
    /// `deleted_at` 的「未删除」取值。
    const ALIVE: i64 = 0;

    /// 这张表的 `updated_at` 列。
    fn updated_at() -> Self::Column;
    /// 这张表的 `deleted_at` 列。
    fn deleted_at() -> Self::Column;

    /// 未被软删除的行（列带表名限定，join 时也不会认错）。
    fn alive() -> Expr {
        Self::deleted_at().eq(Self::ALIVE)
    }

    /// 给一次批量更新补上 `updated_at = 当前毫秒`。
    fn touched(update: UpdateMany<Self>) -> UpdateMany<Self> {
        update.col_expr(Self::updated_at(), DbClock::now_ms())
    }

    /// 软删除：只动还活着的行，`deleted_at` 与 `updated_at` 写成当前毫秒。调用方再加自己的条件（主键、归属）。
    fn soft_delete() -> UpdateMany<Self> {
        Self::touched(Self::update_many())
            .col_expr(Self::deleted_at(), DbClock::now_ms())
            .filter(Self::alive())
    }
}

/// 库里的「现在」（Unix 毫秒）。时间戳一律取数据库时钟，不用应用机器的：多副本之间时钟有偏差，
/// 同一行的 `created_at` 与之后的 `updated_at` 可能出现倒序。迁移里的列默认值与运行时的更新共用这一个表达式。
pub struct DbClock;

impl DbClock {
    /// `now()` 是事务开始时刻：同一事务里写的几个时间戳相等，便于对账。
    const NOW_MS_SQL: &'static str = "(EXTRACT(EPOCH FROM now()) * 1000)::bigint";

    pub fn now_ms() -> Expr {
        Expr::cust(Self::NOW_MS_SQL)
    }
}
