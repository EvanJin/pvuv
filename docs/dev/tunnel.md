# 本地开发隧道（Cloudflare Tunnel）

2026-12-04 照 meme 的 `docs/dev/tunnel.md` 建（用户：「参考 meme 项目的隧道配置，新增 uvmeter 的本地隧道」）。

`https://dev.uvmeter.ai` 经 Cloudflare Tunnel 转到本机 frontend（5393），`make tunnel` 起（前台，compose 全栈要先起着）。
**只暴露 frontend**：`/api` 由 Vite 的 dev proxy 同源转给 backend（`frontend/config/dev-server.ts`），登录 cookie 也种在这个域上，
不给 backend 单独开入口。

用途：

- **Waffo 测试环境的回调**：Waffo 打不到 localhost，回调地址登记成 `https://dev.uvmeter.ai/api/billing/webhooks/waffo`（见 `DEPLOY.md` 4b）；
  地址固定，不像临时隧道（`trycloudflare.com`）每次重启都变、要重新登记；
- 手机、别人的电脑打开开发站。

现状：隧道 `uvmeter-dev`（`c4718a0d-05a6-4b46-9fb0-88849fd9b157`，2026-12-04 建），凭证 `~/.cloudflared/c4718a0d-….json`，
配置 `~/.cloudflared/uvmeter-dev.yml`（内容同下面第 2 步）。换机器或重建时照下面做一遍。

## 一次性准备（会在 Cloudflare 账号里建东西，由用户执行）

隧道建在 `~/.cloudflared/cert.pem` 所在的账号；2026-12-04 核对过，它与 uvmeter.ai 是同一个账号（`54b0cf72…`），不用重新登录。

1. 建隧道（凭证写到 `~/.cloudflared/<隧道 ID>.json`）：
   ```bash
   cloudflared tunnel create uvmeter-dev
   ```
2. 写配置 `~/.cloudflared/uvmeter-dev.yml`（路径与隧道名在 Makefile 的 `TUNNEL_CONFIG` / `TUNNEL_NAME`）：
   ```yaml
   tunnel: uvmeter-dev
   credentials-file: /Users/<你>/.cloudflared/<隧道 ID>.json

   ingress:
     # 只暴露 frontend（5393）；/api 由 Vite 的 dev proxy 同源转给 backend（15200），不单独暴露
     - hostname: dev.uvmeter.ai
       service: http://localhost:5393
     - service: http_status:404
   ```
3. DNS：Cloudflare 后台 uvmeter.ai 的 DNS 里**手动**加一条 CNAME `dev` → `<隧道 ID>.cfargotunnel.com`，开代理。
4. `make up-d && make tunnel`，打开 `https://dev.uvmeter.ai`；`curl -sS https://dev.uvmeter.ai/api/health` 应回 `"db":true`。

## 坑（照 meme，本机同时跑着 prow / meme / museify 的隧道）

- **启动必须带 `--config`**（`make tunnel` 已固定）：不带时读默认的 `~/.cloudflared/config.yml`（prow 的），它的 `tunnel:`
  会盖过命令行给的隧道名 —— 进程照样起来，实际是给 prow 的隧道多挂一个副本，uvmeter-dev 没有连接，访问回 **1033**。
  判据：`cloudflared tunnel --config ~/.cloudflared/uvmeter-dev.yml info uvmeter-dev` 看有没有连接。
- **别用 `cloudflared tunnel route dns` 建记录**：它按 `cert.pem` 里登录时选的 zone 拼名字，记录会被建到别的域下面。在后台手动加。
- Vite 只认 `DevServer.ALLOWED_HOSTS`（`frontend/config/dev-server.ts`）里的 Host，换域名一起改，否则页面回
  「Blocked request. This host is not allowed」。
- 不让抓也不让收：dev 服务器给每条响应带 `X-Robots-Tag: noindex, nofollow`、`Cache-Control: no-store`（Cloudflare 不缓存开发中的脚本），
  `/robots.txt` 整站 `Disallow: /`（隧道不经过 Worker，不加这条拿到的是正式站那份）。
- 本机代理工具开着 fake-ip 时，域名不存在会表现为 `SSL_ERROR_SYSCALL` 而不是解析失败 —— 先 `dig +short dev.uvmeter.ai @1.1.1.1` 确认公网 DNS，再查隧道。

## 经隧道登录 / 付款回跳

backend 校验 OAuth 回调地址必须等于 `UVMETER_AUTH__APP_BASE_URL + /oauth/callback`，所以要在隧道上登录：

1. Google 控制台给开发用的 OAuth 客户端加回调地址 `https://dev.uvmeter.ai/oauth/callback`；
2. `docker/.env.dev` 里 `UVMETER_AUTH__APP_BASE_URL=https://dev.uvmeter.ai`、`UVMETER_AUTH__COOKIE_SECURE=true`，然后 `make down && make up-d`。

这时 `http://localhost:5393` 上就登录不了了（回调地址对不上），两者二选一；改回来同样要重建容器。
`APP_BASE_URL` 是 https 时，结账会把 `https://dev.uvmeter.ai/billing` 作为付完款的回跳地址传给 Waffo（非 https 时不传，Waffo 付款时会拒）。

只收 Waffo 回调、不在隧道上登录时不用改这两项：回调不看登录态。
