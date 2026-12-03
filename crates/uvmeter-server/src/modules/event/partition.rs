use std::time::Duration;

use anyhow::Context;
use chrono::{Datelike, NaiveDate, Utc};
use sea_orm::sea_query::{Alias, Expr, Table};
use sea_orm::{ConnectionTrait, DatabaseConnection};
use tracing::{error, info};

use crate::entity::t_events;

/// 维护 `t_events` 的月分区（`t_events_YYYY_MM`）：提前创建当月及之后若干个月的分区。
///
/// 必须「提前」：一旦某月的数据先落进了默认分区，再建该月分区会失败（PG 会校验默认分区里的行），
/// 只能人工搬迁。
#[derive(Debug, Clone)]
pub struct EventPartitionMaintainer {
    db: DatabaseConnection,
}

impl EventPartitionMaintainer {
    /// 提前量：当月 + 后 2 个月。即使维护任务停摆两个月也不会写进默认分区。
    const MONTHS_AHEAD: u32 = 2;
    /// 后台巡检间隔。
    const CHECK_INTERVAL: Duration = Duration::from_secs(6 * 60 * 60);

    pub fn new(db: DatabaseConnection) -> Self {
        Self { db }
    }

    /// 确保分区存在（幂等）。
    pub async fn ensure(&self) -> anyhow::Result<()> {
        let today = Utc::now().date_naive();
        let mut month_start = NaiveDate::from_ymd_opt(today.year(), today.month(), 1)
            .context("compute current month start")?;
        for _ in 0..=Self::MONTHS_AHEAD {
            let next_start = Self::next_month(month_start)?;
            self.create_partition(month_start, next_start).await?;
            month_start = next_start;
        }
        Ok(())
    }

    /// 在后台按固定间隔巡检。失败只记日志：默认分区兜底，不应因此拖垮消费。
    pub fn spawn_periodic(self) {
        tokio::spawn(async move {
            let mut ticker = tokio::time::interval(Self::CHECK_INTERVAL);
            loop {
                ticker.tick().await;
                if let Err(err) = self.ensure().await {
                    error!(error = ?err, "ensure event partitions failed");
                }
            }
        });
    }

    async fn create_partition(&self, from: NaiveDate, to: NaiveDate) -> anyhow::Result<()> {
        // 分区名跟父表一样带 `t_` 前缀。名字固定按月生成：IF NOT EXISTS 靠名字认出已有分区，
        // 名字一变就会去建范围重叠的新分区而失败。
        let name = format!("t_events_{}", from.format("%Y_%m"));
        // DDL 不支持绑定参数，sea-query 把边界值内联成字面量；边界由日期算出，不含外部输入。
        let statement = Table::create()
            .table(Alias::new(name.as_str()))
            .if_not_exists()
            .partition_of(t_events::Entity)
            .values_from_to([Expr::val(from.and_hms_opt(0, 0, 0).unwrap_or_default().and_utc())], [
                Expr::val(to.and_hms_opt(0, 0, 0).unwrap_or_default().and_utc()),
            ])
            .to_owned();
        self.db
            .execute(&statement)
            .await
            .with_context(|| format!("create partition {name}"))?;
        info!(partition = %name, "event partition ensured");
        Ok(())
    }

    fn next_month(date: NaiveDate) -> anyhow::Result<NaiveDate> {
        let (year, month) = match date.month() {
            12 => (date.year() + 1, 1),
            m => (date.year(), m + 1),
        };
        NaiveDate::from_ymd_opt(year, month, 1).context("compute next month start")
    }
}
