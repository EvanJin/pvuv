#!/usr/bin/env bash
# 发布前检查部署配置里没有占位值(`make deploy-frontend` / `make deploy-edge` 先跑它)。
#
# 正式域名还没定(设计稿 Design notes › OPEN 1),仓库里的 wrangler 配置先用 example 占位;KV 的 id 也是 PLACEHOLDER_*。
# 带着占位发出去会把 Worker 挂到不存在的域名、或绑到不存在的 KV 上 —— wrangler 有时报错,有时只是静默地没生效。
# 这里在任何上传之前拦下,并列出是哪一行。
#
# 用法: tools/release/check-placeholders.sh <文件>...
set -euo pipefail

status=0
for file in "$@"; do
  # 只看配置值,跳过注释行(TOML 的 # 注释)
  hits=$(grep -nE 'example\.(com|org)|humanmeter\.example|PLACEHOLDER_' "$file" | grep -vE '^[0-9]+:\s*#' || true)
  if [ -n "$hits" ]; then
    echo "✗ $file 里还有占位值,先换成正式的(见 DEPLOY.md「上线前要换掉的占位」):" >&2
    echo "$hits" | sed 's/^/    /' >&2
    status=1
  fi
done

[ "$status" -eq 0 ] && echo "部署配置里没有占位值"
exit "$status"
