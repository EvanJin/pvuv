-- 站点：一个站点可绑定多个域名/子域名（allowed_domains 白名单，防 site_id 盗用）。
-- 变更后需同步到边缘 KV（SITE_CONFIG，key = site:{site_id}），格式见 uvmeter_core::wire::site_config。
CREATE TABLE sites (
    site_id         TEXT PRIMARY KEY CHECK (site_id ~ '^[A-Za-z0-9]{8}$'),
    name            TEXT NOT NULL,
    allowed_domains TEXT[] NOT NULL DEFAULT '{}',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 事件原始表，按 ts 月分区。
-- 参考实现在 D1 上手工按月分表；这里用 PostgreSQL 原生分区，保留期清理直接 DROP 整个月分区，
-- 比 DELETE 快几个数量级且不留膨胀。分区由源站 EventPartitionMaintainer 提前创建。
CREATE TABLE events (
    -- 队列消息 ID：消息重投时不变，配合主键实现「写入失败重投」的幂等。
    event_id        TEXT NOT NULL,
    -- 边缘接收时间（不采信客户端时间）。
    ts              TIMESTAMPTZ NOT NULL,
    site_id         TEXT NOT NULL,
    event           TEXT NOT NULL,
    visitor_id      TEXT NOT NULL,
    session_id      TEXT NOT NULL,
    user_id         TEXT,

    url             TEXT NOT NULL,
    hostname        TEXT NOT NULL,
    path            TEXT NOT NULL,
    referrer        TEXT,
    utm_source      TEXT,
    utm_medium      TEXT,
    utm_campaign    TEXT,
    utm_term        TEXT,
    utm_content     TEXT,
    click_id_type   TEXT,
    click_id        TEXT,

    country         TEXT,
    region          TEXT,
    city            TEXT,
    timezone        TEXT,
    asn             BIGINT,
    as_organization TEXT,
    colo            TEXT,
    http_protocol   TEXT,
    tls_version     TEXT,
    user_agent      TEXT,
    ip_hash         TEXT NOT NULL,
    ip_prefix_hash  TEXT NOT NULL,

    screen_width    INTEGER,
    screen_height   INTEGER,
    lang            TEXT,
    duration_ms     BIGINT,
    props           JSONB,

    bot_score       SMALLINT NOT NULL,
    verdict         TEXT NOT NULL,
    -- 位图是 u32，用 BIGINT 存避免最高位落到 INTEGER 的符号位上。
    bot_flags       BIGINT NOT NULL,
    score_stage     TEXT NOT NULL,

    -- 分区表的主键必须包含分区键。
    PRIMARY KEY (event_id, ts)
) PARTITION BY RANGE (ts);

-- 兜底分区：分区维护失效时事件不至于写失败。
-- 注意：默认分区里一旦有某月的数据，再创建该月分区会失败，需要人工搬迁，所以维护任务必须提前建分区。
CREATE TABLE events_default PARTITION OF events DEFAULT;

-- 看板主查询：按站点 + 事件类型 + 时间范围。
CREATE INDEX events_site_event_ts_idx ON events (site_id, event, ts);
