use crate::http::error::ApiError;

/// 站点域的业务错误（码段 `x02xx`）。
#[derive(Debug, Clone, Copy)]
pub enum SiteError {
    /// 站点不存在，或不属于当前账号（两者不区分，避免泄露别人的站点 ID 是否存在）。
    NotFound,
    /// 同步边缘 KV 失败：库里的改动已回滚，可以直接重试。
    EdgeSyncFailed,
}

impl From<SiteError> for ApiError {
    fn from(err: SiteError) -> Self {
        match err {
            SiteError::NotFound => ApiError::business(40402, "ERR_SITE_NOT_FOUND", "Site not found."),
            SiteError::EdgeSyncFailed => ApiError::business(
                50202,
                "ERR_SITE_EDGE_SYNC",
                "Could not publish the site to the edge. Nothing was saved; please retry.",
            ),
        }
    }
}
