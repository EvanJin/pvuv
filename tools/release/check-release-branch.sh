#!/usr/bin/env bash
# 发 frontend / 边缘 Worker 之前的分支检查(`make deploy-frontend` / `make deploy-edge` 先跑它)。
# 2026-12-02 从 meme 仓移植(用户:发版规则「照 meme」),第一个参数是要发的东西的名字,只用于提示。
# 这两样在**本机工作区**构建再上传,不像 backend 那样从远端提交构建,所以要保证本机这份代码就是要发的那一版:
#
#   - 当前分支是 release/*(在 release 分支上发版,与 tools/release/tag.sh 一致);
#   - 工作区没有改动(已跟踪文件;未跟踪的不管,构建不读它们);
#   - 本地与 origin/<分支> 是同一个提交(没推的、没拉的都不行:发出去的要能在远端找到)。
#
# 不通过就退出 1,什么都不构建、不上传。
set -euo pipefail

what="${1:-frontend}"
current=$(git branch --show-current)
[[ "$current" == release/* ]] || {
  echo "当前分支是 '${current:-（游离 HEAD）}',不是 release/*:切到要发的 release 分支再部署 ${what}" >&2
  exit 1
}

if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "工作区有没提交的改动,发出去的会与任何提交都对不上:先提交或 stash" >&2
  git status --short --untracked-files=no >&2
  exit 1
fi

git fetch --quiet origin "$current"
local_head=$(git rev-parse HEAD)
remote_head=$(git rev-parse --verify --quiet "origin/${current}^{commit}" || true)
if [ "$local_head" != "$remote_head" ]; then
  echo "本地 ${current}($(git rev-parse --short HEAD))与 origin/${current}(${remote_head:0:7})不一致:先 push / pull" >&2
  exit 1
fi

echo "${what} 将从 ${current} @ $(git log -1 --format='%h %s') 构建并部署"
