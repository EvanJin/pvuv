#!/usr/bin/env bash
# 发版 backend:打 tag、推 tag,再把 tag 指向的提交强推到部署分支 deploy/backend,Railway 的 backend 服务监听那个分支自动部署。
# 2026-12-02 从 meme 仓的 tools/release/tag.sh 原样移植(用户:发版规则「照 meme」;meme 又是照 prow 的);
# 本仓只有一个 Railway 服务(Rust 的 uvmeter,按 railway.json 构建),所以服务名固定为 backend。
#
#   backend → tag backend-vX.Y.Z → 分支 deploy/backend
#
# 用法(一般经 Makefile 调):
#   tools/release/tag.sh <X.Y.Z> [REF]
#
# - **新版本**:REF 留空 = 当前所在的 `release/*` 分支在远端的最新提交(`origin/release/…`)。**在 release/* 分支上发版**
#   不在 release/* 分支上时必须给 REF;
#   不论哪种,要发的提交都得已经在某条远端 release/* 分支上。
# - **tag 已存在**:不再打 tag,直接把那个 tag 的提交推到部署分支 —— 上次推 tag 成功但部署没推上去、
#   或者要**回滚**到旧版本,都走这条(例:make release-backend VERSION=0.1.0)。
# - 全在本地完成,不经过 GitHub Actions。
#
# 推送前会打印要发的提交、与线上当前版本的差异,并要求输入 y 确认:推出去就是线上部署。
set -euo pipefail

version="${1:-}"
ref="${2:-}"
branch=deploy/backend

usage() {
  echo "用法: make release-backend VERSION=X.Y.Z [REF=origin/release/…](在 release/* 分支上可省略 REF)" >&2
  exit 2
}

[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || {
  echo "VERSION 格式应为 X.Y.Z(不带 v),收到: '${version}'" >&2
  usage
}

tag="backend-v${version}"

git fetch --quiet --tags origin

existing=$(git rev-parse --verify --quiet "refs/tags/${tag}^{commit}" || true)

if [ -n "$existing" ]; then
  # tag 已存在:只部署。给了 REF 却和 tag 指向的不是同一个提交,多半是版本号写错了,不猜
  if [ -n "$ref" ] && [ "$(git rev-parse --verify --quiet "${ref}^{commit}" || true)" != "$existing" ]; then
    echo "tag ${tag} 已存在,指向 $(git rev-parse --short "$existing"),与 REF=${ref} 不是同一个提交。" >&2
    echo "版本号不能复用:发新提交请换一个 VERSION;重新部署这个 tag 请去掉 REF。" >&2
    exit 1
  fi
  commit="$existing"
  mode="重新部署已有 tag"
else
  # 发版分支是 release/*:默认发当前分支在**远端**的最新提交(不用本地 HEAD,本地可能有没推的提交)
  if [ -z "$ref" ]; then
    current=$(git branch --show-current)
    [[ "$current" == release/* ]] || {
      echo "当前分支是 '${current:-（游离 HEAD）}',不是 release/*:切到要发的 release 分支再发,或用 REF= 指定" >&2
      usage
    }
    ref="origin/${current}"
    unpushed=$(git rev-list --count "${ref}..HEAD" 2>/dev/null || echo 0)
    if [ "$unpushed" != "0" ]; then
      echo "⚠️ 本地 ${current} 比 ${ref} 多 ${unpushed} 个没推的提交,它们**不会**发出去(要发先 git push)" >&2
    fi
  fi
  commit=$(git rev-parse --verify --quiet "${ref}^{commit}") || {
    echo "REF 不存在: ${ref}(新分支要先推到远端)" >&2
    exit 2
  }
  mode="新版本(来自 ${ref})"
fi

# 只发已经在远端 release/* 分支上的提交:本地独有、或只在别的分支上的提交会随部署分支被推上去,却看不出它从哪个版本来
if [ -z "$(git branch -r --contains "$commit" | grep -E '^\s*origin/release/')" ]; then
  echo "提交 $(git rev-parse --short "$commit") 不在任何远端 release/* 分支上:先把它合进 release 分支并推上去" >&2
  exit 1
fi

deployed=$(git rev-parse --verify --quiet "refs/remotes/origin/${branch}" || true)

echo "服务:     backend"
echo "tag:      ${tag}(${mode})"
echo "要发的:   $(git log -1 --format='%h %s' "$commit")"
if [ -z "$deployed" ]; then
  echo "线上当前: 无(远端还没有 ${branch} 分支)"
elif [ "$deployed" = "$commit" ]; then
  echo "线上当前已经是这个提交,推送不会触发部署。要强制重新部署请在 Railway 面板点 Redeploy。"
  exit 0
else
  echo "线上当前: $(git log -1 --format='%h %s' "$deployed")"
  if git merge-base --is-ancestor "$deployed" "$commit"; then
    echo "将新增的提交(最多 30 条):"
    git log -n 30 --format='  %h %s' "${deployed}..${commit}"
  elif git merge-base --is-ancestor "$commit" "$deployed"; then
    echo "⚠️ 这是回滚,将撤下的提交(最多 30 条):"
    git log -n 30 --format='  %h %s' "${commit}..${deployed}"
  else
    echo "⚠️ 要发的提交与线上版本不在同一条线上(分叉),确认 REF 没有选错"
  fi
fi
echo

read -r -p "推送后会触发 backend 的线上部署,确认?[y/N] " answer
case "$answer" in
  y | Y) ;;
  *)
    echo "已取消,什么都没推"
    exit 1
    ;;
esac

if [ -z "$existing" ]; then
  git tag -a "$tag" "$commit" -m "release backend v${version}"
fi
# 已存在的 tag 可能只在本地(上次推失败),推一次;远端已有时是空操作
git push origin "refs/tags/${tag}"
git push origin "${commit}:refs/heads/${branch}" --force
echo "已把 ${tag} 推到 ${branch},部署进度看 Railway 面板。"
