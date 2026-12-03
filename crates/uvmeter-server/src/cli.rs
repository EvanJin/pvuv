use std::path::PathBuf;

use clap::{Parser, Subcommand};

/// 命令行参数。
#[derive(Debug, Parser)]
#[command(name = "uvmeter", version, about = "uvmeter 源站：事件消费与查询 API")]
pub struct Cli {
    /// 配置文件路径；文件不存在时只用环境变量（`UVMETER_` 前缀，层级用 `__` 分隔）。
    #[arg(long, env = "UVMETER_CONFIG", default_value = "config.toml")]
    pub config: PathBuf,

    #[command(subcommand)]
    pub command: Command,
}

/// 进程角色。拆成子命令是为了量大时各自独立扩缩容。
#[derive(Debug, Subcommand)]
pub enum Command {
    /// 提供 HTTP 查询 API。
    Serve,
    /// 从队列拉取事件写入数据库。
    Consume {
        /// 本地开发用：从 jsonl 文件读取 `QueuedEvent`（每行一条），读完即退出。
        /// wrangler 本地模式不提供 pull 接口，不用它就没法在本地跑通消费链路。
        #[arg(long)]
        from_file: Option<PathBuf>,
    },
    /// 执行数据库迁移并预建事件分区。发版流程里先跑它，再滚动替换服务。
    Migrate,
    /// 单机部署：迁移后同时运行 serve 与 consume。
    All,
    /// 把套餐目录同步成 Waffo 订阅商品并写入 `t_prices`（默认只读，列出要做的事）。**写 Waffo，由用户执行。**
    WaffoCatalog {
        /// 真的建 / 改商品、分组、回调，并写 `t_prices`。
        #[arg(long)]
        apply: bool,
        /// 把测试环境的商品与分组发布到正式环境（要用测试密钥；不带 --yes 只打印）。
        #[arg(long, conflicts_with_all = ["apply", "webhook_url"])]
        publish: bool,
        /// 配合 --publish：真的发布（不能撤回）。
        #[arg(long, requires = "publish")]
        yes: bool,
        /// 登记或更新这个回调地址（https），如 `https://api.uvmeter.ai/api/billing/webhooks/waffo`。
        #[arg(long)]
        webhook_url: Option<String>,
    },
}
