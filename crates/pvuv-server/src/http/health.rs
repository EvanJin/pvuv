/// 存活探针。只表示进程在跑；依赖数据库的就绪检查等引入负载均衡时再加。
pub struct HealthController;

impl HealthController {
    /// `GET /healthz`
    pub async fn check() -> &'static str {
        "ok"
    }
}
