---
name: uvmeter-release
description: Prepare an Uvmeter release checklist and run the post-release branch rollover. Use when the user asks for a release checklist (发版清单 / 发布清单), whether the current release branch is ready to ship, what to run to release backend, edge or frontend, or says the release is done (发版完成).
---

# Uvmeter 发版

2026-12-03 照 meme 仓的 `meme-release` 技能移植（用户：「把 meme 项目的发布流程和规范同步到这个项目」）。命令、脚本的检查项与已知坑在
`DEPLOY.md`、`Makefile` 与 `tools/release/`；本技能只规定**发版前要核对什么、清单怎么写、发完之后做什么**。

**正式发布由用户执行**：代理负责核对、提交与推送（用户要求时）、给出发版清单，以及发版完成后的合并与切分支。
代理**不运行** `make release-backend`、`make deploy-edge`、`make deploy-frontend`、`wrangler deploy` / `wrangler secret put`、
`bun run seo:indexnow … --submit` 这类会写线上的命令，也不在 Railway / Supabase / Cloudflare 面板上改东西；只做只读核对
（`curl` 正式站、`git` 查询、`make *-check` 的 dry-run）。

与 meme 不同的地方：

- **三样东西分开发**：backend（Railway，打 tag）、edge（`crates/uvmeter-edge` + `packages/sdk` 的 insight.js，Cloudflare Workers）、
  frontend（Cloudflare Workers）。默认顺序 **backend → edge → frontend**，理由见 `DEPLOY.md`「发版」。
- **版本号在两套包管理里**：Cargo workspace（`Cargo.toml` 的 `[workspace.package] version`，三个 crate 继承）+ 前端与 SDK
  （`frontend/package.json`、`packages/sdk/package.json`）。`packages/ioc`、`packages/http-client` 是从 meme 移植的框架包，有自己的版本号，不跟应用版本走。
- **分支名带 `v`**：`release/vX.Y.Z`（本仓从 `release/v0.1.0` 开始就这么叫；meme 不带 v）。tag 仍是 `backend-vX.Y.Z`（`tools/release/tag.sh`）。
- **库迁移不是启动时同步**：SeaORM 迁移在 `crates/uvmeter-server/src/migration/`，Railway 部署前跑 `uvmeter migrate`（`railway.json` 的 `preDeployCommand`）。

## 一、发版前核对

在当前 `release/vX.Y.Z` 分支上逐项核对，每一项的结论都要写进清单。

1. **分支与版本号**：当前分支是 `release/*`；下面几处都是 X.Y.Z：
   - `Cargo.toml` 的 `[workspace.package] version`，以及 `Cargo.lock` 里 `uvmeter-core` / `uvmeter-edge` / `uvmeter-server` 三条；
   - `frontend/package.json`、`packages/sdk/package.json`，以及 `bun.lock` 里 `frontend`、`packages/sdk` 两个工作区条目。
2. **工作区必须干净（会挡住 edge 与 frontend 发布）**：`git status --porcelain --untracked-files=no` 必须为空。
   - `make deploy-frontend` / `make deploy-edge` 第一步 `tools/release/check-release-branch.sh` 遇到**已跟踪文件**有未提交改动就退出，什么都不构建；
     这两样在本机工作区构建，有改动时发出去的东西对不上任何提交。
   - 有改动时在清单里**逐个列出文件**，说明是不是这一版的内容，问用户提交还是 `git stash`。不是代理本次改的文件，先 `git diff` 看清楚再问，不擅自提交或丢弃。
   - 未跟踪文件不挡发布（构建不读），但要看一眼有没有该入库的（新的 `docs/seo/` 存档之类）。
3. **本地与远端同一个提交**：`git fetch origin`，本地 HEAD = `origin/release/vX.Y.Z`。没推的提交 edge / frontend 发不了；backend 只发远端最新提交，
   本地多出来的不会被带上（`tools/release/tag.sh` 会提示）。
4. **这一版改了什么**：与上一版 backend 的 tag 比，`git log --oneline backend-v<上一版>..origin/release/vX.Y.Z` 与 `git diff --stat`。按目录判断要发哪几样：
   - `crates/uvmeter-server/`、`crates/uvmeter-core/`（除版本号外）→ 发 **backend**；
   - `crates/uvmeter-edge/`、`crates/uvmeter-core/`、`packages/sdk/` → 发 **edge**（core 是两边共用的，动了它两样都发）；
   - `frontend/`、`packages/ioc`、`packages/http-client` → 发 **frontend**；
   - 只动了文档 / 版本号 → 写明「不需要发」或只发某一样；不用发的那样不打新 tag、不重新部署。
   - **契约变了**写明顺序与「顺序反了会怎样」：前后端接口（请求 / 响应字段）；边缘 → 队列 → backend 的 `IngestEvent`（`schema_version`：
     backend 不认识比自己新的版本、不 ack 等它进死信队列，所以 backend 必须先发）；SDK 上报字段与 `IngestEvent` 一一对应。
5. **正式库与外部服务要做的事**（diff 里出现就列，没有就写「无」）：
   - 新迁移（`crates/uvmeter-server/src/migration/`）：部署前自动跑。核对**没有改已执行过的迁移**（结构变更只能加新迁移）、新加的 NOT NULL 列有默认值、
     表 / 索引 / 约束以 `t_` 开头、审计字段与软删照库表规范。写明这次迁移会做什么、能不能在旧版本 backend 还在跑时执行（部署期间新旧容器会交替）。
   - 新环境变量：backend 的在 Railway 面板配（前缀 `UVMETER_`，层级 `__`）；frontend 构建期变量在 `docker/.env.deploy`（`make deploy-frontend` 会检查）；
     Worker 的 vars 在 `wrangler.json` / `wrangler.toml`（入库）、密钥用 `wrangler secret put`（交给用户执行）。
   - Cloudflare 资源（KV、队列、自定义域、Workers 付费版这类账号级前提）：新增或改名时列出用户要执行的命令。
6. **门禁**：`make lint`（clippy 含 wasm、ast-grep、biome、`routes:check`、tsc）。改到公开页或 `frontend/worker.ts` 时再跑一次前端生产构建
   （`bun run --filter @uvmeter/frontend build`，要本机 Chrome；构建检查 `SnapshotCheck` 在里面）；其余情况不必，`make deploy-frontend` 自己会构建并检查。
7. **公开页影响**（见 `docs/standards/seo-geo.md`）：改到公开页的文字、标题、结构化数据时，写明 IndexNow 会报哪些页；只改结构化数据时提醒发版后手动
   `bun run --filter @uvmeter/frontend seo:indexnow <地址> --submit`；新公开页发布后要在 Search Console 手动「请求编入索引」（IndexNow 不通知 Google）。
   不是 SEO 的改动碰到公开页时，说明改前改后的公开产物是否零差异。

## 二、发版清单的格式

用中文、按下面的顺序写，每节都写，没有的写「无」。

1. **版本**：版本号、分支、最新提交（短 hash + 标题）、本地与远端是否一致、版本号是否已改（几处都对上）。
2. **这一版的内容**：几条要点；**backend / edge / frontend 各要不要发**。
3. **发布前必须处理**：未提交的改动（逐个文件，说明会挡住 `make deploy-edge` / `make deploy-frontend`）、没推的提交。没有就写「工作区干净、已推送」。
4. **正式库 / 外部服务**：第一节第 5 项的结论。
5. **发布顺序与命令**（代码块，按顺序，只列这一版要发的）：
   ```bash
   make release-backend VERSION=X.Y.Z      # 这一版要发 backend 时（会列出差异、问 y）
   curl -s https://api.uvmeter.ai/api/health
   make deploy-edge                        # 这一版要发 edge 时
   make deploy-frontend                    # 这一版要发 frontend 时（构建 → IndexNow 比较 → wrangler deploy → IndexNow 提交）
   ```
   写明顺序反了的后果。
6. **发布后检查**：`DEPLOY.md`「发布后自查」的几条，加上这一版每个改动在正式站上怎么验（具体页面、具体操作、期望结果）；
   动了 frontend Worker 的，看 Workers 面板的错误数与 CPU 时间（公开页实时 SSR 超 CPU 上限时报 1102、不会退回预渲染）。
7. **发版完成之后**：提醒用户说「发版完成」后代理会做第三节的收尾。

## 三、发版完成之后（收到用户的「发版完成」才做）

合并、推送、检查通过都**不算**发版完成；只有用户明确说「发版完成」才做下面这些：

1. 把 `release/vX.Y.Z` 快进合进 `main` 并推送（不能快进时停下问用户，不擅自 merge commit 或 rebase）。
2. 从最新 `origin/main` 切 `release/vX.Y.(Z+1)`（用户指定了别的版本号就用那个）。
3. 第一个提交只改版本号：`Cargo.toml` 的 workspace 版本、`frontend/package.json`、`packages/sdk/package.json`；
   跑 `cargo metadata --format-version 1 > /dev/null`（顺带更新 `Cargo.lock` 三条）与 `bun install`（更新 `bun.lock` 两条），
   再用 `cargo metadata --locked --format-version 1 > /dev/null` 与 `bun install --frozen-lockfile --dry-run` 确认锁文件对得上；
   提交 `chore(release): bump version to X.Y.(Z+1)`，`git push -u origin release/vX.Y.(Z+1)`
   （`make deploy-*` 与 `make release-backend` 都要求分支在远端，没推会报 `couldn't find remote ref release/…`）。
4. 核对线上：正式站首页、这一版改动的页面能打开，`/api/health` 正常；发现问题告诉用户，修正留到新分支。
5. 更新记忆里的「开发分支」那一条为新分支。

等待「发版完成」期间的修正，继续提交到当前 `release/vX.Y.Z`，不提前切新分支、不提前改版本号。
