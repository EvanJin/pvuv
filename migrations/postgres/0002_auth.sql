-- 控制台账号：只支持 Google 登录（参考实现也只支持 OAuth 登录）。
CREATE TABLE users (
    user_id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    -- Google 账号的稳定标识（id_token 的 sub）。邮箱可能变，sub 不会，按它认人。
    google_sub    TEXT NOT NULL UNIQUE,
    email         TEXT NOT NULL,
    name          TEXT,
    avatar_url    TEXT,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_login_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX users_email_idx ON users (lower(email));

-- 登录会话：cookie 里是随机令牌，库里只存它的 SHA-256。库泄露也拿不到可用的会话。
-- 选不透明令牌而不是 JWT：控制台请求量小，每次查一次库换来随时可吊销（登出、封号立即生效）。
CREATE TABLE sessions (
    token_hash  TEXT PRIMARY KEY,
    user_id     UUID NOT NULL REFERENCES users (user_id) ON DELETE CASCADE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at  TIMESTAMPTZ NOT NULL
);

CREATE INDEX sessions_user_idx ON sessions (user_id);

-- 站点归属。存量站点（0001 时期没有账号）允许为空，控制台看不到它们，`make seed` 可认领。
ALTER TABLE sites ADD COLUMN owner_user_id UUID REFERENCES users (user_id) ON DELETE SET NULL;
CREATE INDEX sites_owner_idx ON sites (owner_user_id);
