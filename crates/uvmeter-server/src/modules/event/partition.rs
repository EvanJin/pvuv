use std::time::Duration;

use anyhow::Context;
use chrono::{Datelike, NaiveDate, Utc};
use sqlx::{AssertSqlSafe, PgPool};
use tracing::{error, info};

/// 维护 `events` 的月分区：提前创建当月及之后若干个月的分区。
///
/// 必须「提前」：一旦某月的数据先落进了默认分区，再建该月分区会失败（PG 会校验默认分区里的行），
/// 只能人工搬迁。
#[derive(Debug, Clone)]
pub struct EventPartitionMaintainer {
    pool: PgPool,
}

impl EventPartitionMaintainer {
    /// 提前量：当月 + 后 2 个月。即使维护任务停摆两个月也不会写进默认分区。
    const MONTHS_AHEAD: u32 = 2;
    /// 后台巡检间隔。
    const CHECK_INTERVAL: Duration = Duration::from_secs(6 * 60 * 60);

    pub fn new(pool: PgPool) -> Self {
        Self { pool }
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
        let name = format!("events_{}", from.format("%Y_%m"));
        // 标识符和边界都由日期生成，不含外部输入，拼接安全；DDL 不支持绑定参数。
        let sql = format!(
            "CREATE TABLE IF NOT EXISTS {name} PARTITION OF events \
             FOR VALUES FROM ('{from} 00:00:00+00') TO ('{to} 00:00:00+00')"
        );
        sqlx::query(AssertSqlSafe(sql))
            .execute(&self.pool)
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
