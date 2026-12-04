.DEFAULT_GOAL := help
.PHONY: help install typecheck lint build \
        up up-d down rebuild restart logs ps refresh health psql seed consume dev-page tunnel \
        release-backend backend-image deploy-frontend deploy-frontend-check deploy-edge deploy-edge-check \
        backend frontend db

# ---- 唯一的 dev 方式：compose 全栈（db + backend + frontend 三个服务都在容器里），照 meme ----
# docker/docker-compose.yml + docker/.env.dev（gitignored；模板 docker/.env.dev.example，变量说明见 compose 里
# backend 服务的注释）。第一次用：cp docker/.env.dev.example docker/.env.dev，再 make up。

COMPOSE := docker compose -f docker/docker-compose.yml --env-file docker/.env.dev
# compose 项目名（= docker-compose.yml 的 name:），命名卷前缀
DEV_PROJECT := uvmeter-dev
# 各服务的 node_modules 命名卷（依赖变更后 `make refresh` 清掉）。
# ⚠️ 与 docker/docker-compose.yml 的 volumes 声明**必须一一对应**：新增 workspace 包时两边都加一行，
# 否则 refresh 清不到它的卷，依赖变更后那个包停在旧状态（症状是 `Module not found`，报错却指向使用方的源码）。
DEV_NODE_MODULES_VOLUMES := frontend_node_modules pkg_ioc_node_modules pkg_http_client_node_modules
# 本机 backend 端口（容器内外同号）
BACKEND_PORT ?= 15200
# 开发库账号/库名，仅供 `make psql` / `make seed` 拼命令用。**必须与 docker-compose.yml 里 db 服务的
# POSTGRES_USER / POSTGRES_DB 一致**——make 读不到 docker/.env.dev，只能在这里重复一份。
DB_USER ?= uvmeter
DB_DATABASE ?= uvmeter
# compose 里的服务名。`up` / `up-d` / `rebuild` / `restart` / `logs` 用它把**位置参数**认出来：
# `make up-d db` 比 `make up-d SERVICE=db` 好敲；可以一次给多个（`make restart backend frontend`）。
# ⚠️ 与 docker/docker-compose.yml 的 services 一一对应，加服务要同步加在这里。
DEV_SERVICES := backend frontend db
SERVICE ?= $(filter $(DEV_SERVICES),$(MAKECMDGOALS))
# 本地开发隧道 uvmeter-dev（2026-12-04）：隧道、凭证与配置都在本机 ~/.cloudflared/ 下，不在仓库里；见 docs/dev/tunnel.md。
# 与 meme 的 memeremix-dev、threadmuse 的 museify-dev 各是一条，几个仓能同时开。
TUNNEL_NAME ?= uvmeter-dev
TUNNEL_CONFIG ?= $(HOME)/.cloudflared/uvmeter-dev.yml

help: ## 显示可用命令
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | \
		awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-18s\033[0m %s\n", $$1, $$2}'

install: ## 安装 JS workspace 依赖（bun）
	bun install

# 门禁：Rust（clippy -D warnings，边缘按 wasm 目标单独查）+ ast-grep 禁止自由函数 + JS 侧 lint/typecheck。
lint: ## 全仓 lint 门禁（clippy + ast-grep + 前端/SDK lint）
	cargo clippy --workspace --exclude uvmeter-edge -- -D warnings
	cargo clippy -p uvmeter-edge --target wasm32-unknown-unknown -- -D warnings
	cargo build -p uvmeter-core --target wasm32-unknown-unknown
	sg scan
	bun run lint

typecheck: ## JS workspace 类型检查
	bun run typecheck

build: ## 生产构建：backend 二进制 + 边缘 wasm + SDK + 前端
	cargo build --release -p uvmeter-server
	bun run --filter @uvmeter/sdk build
	cd crates/uvmeter-edge && worker-build --release
	bun run --filter @uvmeter/frontend build

# ---- compose 全栈 dev ----
# 约定：up/rebuild 前台运行（实时日志），Ctrl-C 停止；彻底清理容器/网络用 down。
# 依赖链：db(healthy) → backend(started) → frontend(started)。backend 第一次起要编译整个 workspace（几分钟），
# 编完之前前端打 /api 会连接被拒，等 `make logs backend` 出现 listening 即可。
# compose 会**顺着 depends_on 把依赖一起拉起来**：`make up-d frontend` 也会起 backend 与 db。

up: ## 前台起 dev（实时日志，Ctrl-C 停止）；例 make up backend（不带服务名则全部）
	$(COMPOSE) up $(SERVICE)

up-d: ## 后台起 dev；例 make up-d db（不带服务名则全部）
	$(COMPOSE) up -d $(SERVICE)

down: ## 停止并移除全部容器/网络（不动依赖卷，也不动数据库数据）
	$(COMPOSE) down

rebuild: ## 重建镜像并前台启动；例 make rebuild frontend（不带服务名则全部）
	$(COMPOSE) up --build $(SERVICE)

restart: ## 重启服务；例 make restart backend（不带服务名则全部）
	$(COMPOSE) restart $(SERVICE)

logs: ## 跟随查看 compose 日志；例 make logs backend（不带服务名则全部）
	$(COMPOSE) logs -f $(SERVICE)

# 服务名当位置参数用时，make 会把它当成另一个目标去构建 —— 这里让它什么都不做。
# **只声明真实存在的服务**，拼错的名字照常报 `No rule to make target`，不会静默成功。
$(DEV_SERVICES):
	@:

ps: ## 查看 compose 容器状态
	$(COMPOSE) ps

psql: ## 进开发库的 psql
	$(COMPOSE) exec db psql -U $(DB_USER) -d $(DB_DATABASE)

refresh: ## 依赖变更后刷新 node_modules 命名卷；之后需 make rebuild
	$(COMPOSE) down
	-docker volume rm $(addprefix $(DEV_PROJECT)_,$(DEV_NODE_MODULES_VOLUMES))

# 刻意**不提供 db-reset 目标**（照 meme）：重置库就是删 docker/volumes/pg_data，确实要重置时手动执行（会清空整个开发库）：
#     make down && rm -rf docker/volumes/pg_data && make up

# 看 body 而不是 curl 的退出码：响应契约是 HTTP 恒 200 + body 里的 code；`db` 为 false 说明 backend 活着但连不上库。
# -sS 而非 -s：backend 没起来时保留连接失败的原因。
health: ## 探测 backend 健康（看 body 的 db 字段）
	curl -sS http://localhost:$(BACKEND_PORT)/api/health && echo

# 本地造数据：把 fixtures/queued-events.jsonl 灌进开发库（走与线上同一条消费代码，(event_id, ts) 去重，可重复执行）。
# 演示站点 Ab3xK9pQ 归属到 OWNER 这个邮箱的账号（需先用这个 Google 账号登录过一次控制台）；已软删除的会被恢复。
# 站点的雪花 id 在 SQL 里按同样的位布局算（见 infra/snowflake.rs：纪元 2026-01-01、时间左移 22 位），
# 机器号固定 1023、序列 0：只是一条开发数据，与应用发的号撞上需要同一毫秒且机器号哈希恰为 1023，可忽略。
seed: ## 灌入演示数据；例 make seed OWNER=you@example.com
	@test -n "$(OWNER)" || { echo "用法: make seed OWNER=<已登录过控制台的邮箱>"; exit 1; }
	$(COMPOSE) exec -T db psql -v ON_ERROR_STOP=1 -U $(DB_USER) -d $(DB_DATABASE) -c \
		"INSERT INTO t_sites (id, site_id, name, allowed_domains, user_id) \
		 SELECT (((EXTRACT(EPOCH FROM now()) * 1000)::bigint - 1767225600000) << 22) | (1023 << 12), \
		        'Ab3xK9pQ', 'Demo', '{example.com}', id \
		 FROM t_users WHERE lower(email) = lower('$(OWNER)') AND deleted_at = 0 \
		 ON CONFLICT (site_id) DO UPDATE SET user_id = EXCLUDED.user_id, deleted_at = 0, \
		   updated_at = (EXTRACT(EPOCH FROM now()) * 1000)::bigint"
	$(COMPOSE) exec backend ./target/debug/uvmeter consume --from-file fixtures/queued-events.jsonl

# ---- 采集链路联调（真实队列）----
# 本地 wrangler dev 写不进真实队列，完整链路要用部署好的开发版边缘（crates/uvmeter-edge/wrangler.toml 的 [env.dev]）：
#   浏览器（make dev-page）→ 开发版边缘 /in → 开发队列 uvmeter-ingest-dev → make consume → 开发库 → 看板
# 队列 id 取自 docker/.env.dev 的 UVMETER_CLOUDFLARE__QUEUE_ID（本地填开发队列，线上 Railway 填正式队列）。

consume: ## 前台从开发队列消费（Ctrl-C 停止；队列 id 见 docker/.env.dev）
	$(COMPOSE) exec backend ./target/debug/uvmeter consume

# 端口 5394 紧挨前端 5393；页面来源主机必须是 localhost（站点白名单里填的就是它），所以绑 localhost 而不是 0.0.0.0。
# 带 SPA 回退（不存在的路径返回 index.html）：在 /pricing 这类 pushState 出来的地址上刷新也不会 404，见脚本说明。
dev-page: ## 起采集联调页 http://localhost:5394/?site=<站点ID>&edge=<开发版边缘地址>
	python3 -I tools/dev/serve_playground.py --port 5394

# ---- 本地开发隧道（Cloudflare Tunnel，照 meme）----
# `https://dev.uvmeter.ai` → 本机 frontend（5393），`/api` 由 Vite 的 dev proxy 同源转给 backend，不给 backend 单独开入口。
# 用途：Waffo 测试环境的回调要一个公网 https 地址；手机 / 别人的电脑打开开发站。建法见 docs/dev/tunnel.md。
#
# ⚠️ **`--config` 不能省，且要写在 `run` 前面。** 不带它时 cloudflared 读默认的 ~/.cloudflared/config.yml ——
# 本机那份是 prow 的，里面的 `tunnel:` 会**盖过命令行给的隧道名**：进程照样起来、日志看着正常，实际是给 prow 的隧道
# 多挂了一个副本，uvmeter-dev 一个连接都没有，访问回 Cloudflare 1033（meme / museify 2026-10-13 踩过）。
# 前台运行，Ctrl-C 停止；compose 全栈要先起着（make up-d），隧道只转发、不负责起服务。
tunnel: ## 起本地开发隧道 https://dev.uvmeter.ai → frontend（前台，Ctrl-C 停止）
	@test -f $(TUNNEL_CONFIG) || { echo "找不到隧道配置 $(TUNNEL_CONFIG)，建法见 docs/dev/tunnel.md"; exit 1; }
	cloudflared tunnel --config $(TUNNEL_CONFIG) run $(TUNNEL_NAME)

# ---- 发布（照 meme：只在 release/* 分支上发版）----
# 三样东西分开发，一次性准备工作与环境变量清单见 DEPLOY.md：
#   backend   → Railway（打 tag + 推 deploy/backend，Railway 监听该分支，按 railway.json 构建；数据库是 Supabase）
#   frontend  → Cloudflare Workers（frontend/wrangler.json：控制台 + 落地页，/api 同源转发到 Railway）
#   edge      → Cloudflare Workers（crates/uvmeter-edge/wrangler.toml：insight.js 与 /in，写 Cloudflare Queue）
#
# 发版顺序：先 backend，再 edge，最后 frontend。
#   - 队列消息有版本号，消费端（backend）必须先认识新版本，边缘才能开始写（见 uvmeter-core 的 QueuedEvent）；
#   - 前端调的接口要先在 backend 上线。

# backend → Railway。新版本：make release-backend VERSION=0.1.0；回滚：用旧版本号再跑一次（tag 已存在时只部署）。
# 推送前列出与线上版本的差异并要求输入 y。deploy/backend 分支只由这个脚本写，别在上面提交。
# 迁移在 Railway 的 preDeployCommand 里跑（`uvmeter migrate`），失败则这次部署不会切流量。
release-backend: ## 发版 / 回滚 backend 到 Railway；例 make release-backend VERSION=0.1.0 [REF=…]
	@tools/release/tag.sh "$(VERSION)" "$(REF)"

backend-image: ## 本地按 crates/uvmeter-server/Dockerfile 构建线上同款镜像（只检查能不能构建，不推送）
	docker build -f crates/uvmeter-server/Dockerfile -t uvmeter-backend:local .

# 构建期变量从 DEPLOY_ENV_FILE 读（gitignored；模板 docker/.env.deploy.example）。它们由 vite 的 define 编进浏览器 JS，
# Cloudflare 的 vars 注入不进去，必须在跑构建的这个 shell 里就有值；缺了直接失败，不会带着占位地址发上线。
DEPLOY_ENV_FILE ?= docker/.env.deploy
LOAD_DEPLOY_ENV = set -a; if [ -f $(DEPLOY_ENV_FILE) ]; then . ./$(DEPLOY_ENV_FILE); fi; set +a

# 步骤（任何一步失败就停）：
#   1. tools/release/check-release-branch.sh：release/* 分支、工作区干净、与远端同一个提交（前端在本机工作区构建）；
#   2. 配置里没有占位；构建期变量齐全（只是本地检查，放在任何上传之前）。`UVMETER_APP_SELF_SITE_ID` 必须**声明**、允许留空
#      （照 meme 的 Turnstile 那条：逼发版的人明确决定挂不挂本站统计，默认值会让「忘了配」和「故意不配」长得一样）；
#   3. `bun run deploy`（frontend/package.json）= 宿主上生产构建（vite build 预渲染 + 构建后一步：构建检查、`.md`、sitemap、llms.txt）
#      → IndexNow 比较（发布前，只记 `.md` 改过 / 新加的页）→ `wrangler deploy` → 把那几页报给 IndexNow（失败时页面已发布，
#      重跑 `bun run --filter @uvmeter/frontend seo:indexnow --pending --submit`）。
# ⚠️ 构建要在**宿主**上跑：构建后一步用本机装的 Chrome（playwright-core 的 channel: chrome）转 Markdown。
# ⚠️ 别跳过构建直接 `wrangler deploy`：dist 里可能是上一次、甚至别的分支的产物；Worker 还 import 了 dist/server/server.js（公开页实时 SSR）。
# ⚠️ 公开页实时 SSR 要 Workers **付费版**（每次渲染约 5–11 ms CPU，免费版上限 10 ms，超了报 1102、不会退回预渲染）。
# 每步单独一行（meme 的结论：含 $(MAKE) 的行即使 make -n 也会真的执行，不能和发布写在同一行）。
deploy-frontend: ## 构建前端并部署到 Cloudflare Workers（控制台 + 落地页；需先 wrangler login；只在 release/* 分支上）
	@tools/release/check-release-branch.sh frontend
	@tools/release/check-placeholders.sh frontend/wrangler.json
	@$(LOAD_DEPLOY_ENV); \
	  : "$${UVMETER_APP_INGEST_ORIGIN:?未设置。在 $(DEPLOY_ENV_FILE) 里写 UVMETER_APP_INGEST_ORIGIN=https://in.uvmeter.ai}"; \
	  : "$${UVMETER_APP_GOOGLE_CLIENT_ID:?未设置。在 $(DEPLOY_ENV_FILE) 里写 UVMETER_APP_GOOGLE_CLIENT_ID=<Google OAuth 客户端 ID>}"; \
	  : "$${UVMETER_APP_SELF_SITE_ID?未声明。在 $(DEPLOY_ENV_FILE) 里写 UVMETER_APP_SELF_SITE_ID=<本站在 Uvmeter 里的站点 ID>；确实不挂本站统计就写成空值}"
	@$(LOAD_DEPLOY_ENV); bun run --filter @uvmeter/frontend deploy

deploy-frontend-check: ## 只检查前端 Worker 配置与打包（wrangler dry-run，不发布、不用登录；先构建过一次：Worker 要 import dist/server/server.js）
	bun run --filter @uvmeter/frontend deploy:check

# 边缘：先构建 insight.js（作为 Worker 的静态资源一起上传），再由 wrangler 调 worker-build 编 wasm 并发布。
deploy-edge: ## 构建 insight.js 与边缘 wasm 并部署到 Cloudflare Workers（需先 wrangler login；只在 release/* 分支上）
	@tools/release/check-release-branch.sh edge
	@tools/release/check-placeholders.sh crates/uvmeter-edge/wrangler.toml
	bun run --filter @uvmeter/sdk build
	cd crates/uvmeter-edge && bunx wrangler@4 deploy

deploy-edge-check: ## 只检查边缘 Worker 配置与打包（wrangler dry-run，不发布）
	bun run --filter @uvmeter/sdk build
	cd crates/uvmeter-edge && bunx wrangler@4 deploy --dry-run --outdir .wrangler/dry-run
