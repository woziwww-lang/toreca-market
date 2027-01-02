#!/usr/bin/env bash
# 网站检查，由 worker.yml 每轮结束时跑。用没登录的身份去访问：
#   1. 首页和数据接口都不能打开。能打开就说明保护被关掉了，谁都能看
#   2. 由 Google 登录把门时，/api/health 必须 200（由 Vercel 把门时，没登录的人连这个也看不到，跳过）
set -euo pipefail
: "${SITE_URL:?}"

status() { curl -sS -m 20 --retry 2 -o /dev/null -w '%{http_code}' -H 'sec-fetch-site: same-origin' "$SITE_URL$1"; }

code="$(status /api/v1/watches)"
case "$code" in
  401 | 302 | 307) echo "login: ok ($code)" ;;
  2*) echo "::error::不登录就能读到数据"; exit 1 ;;
  503) echo "::error::登录没配好（docs/deploy.md 的「登录」），或数据库连不上"; exit 1 ;;
  *) echo "::error::/api/v1/watches 返回 $code"; exit 1 ;;
esac

code="$(status /api/health)"
case "$code" in
  200)
    # 接口要登录、存活检查是开放的：这是 Google 登录的样子。由 Vercel 把门时不该走到这里
    [[ "${SITE_GUARD:-}" != "vercel" ]] || { echo "::error::正式网址没有被 Vercel 保护。到 Settings → Deployment Protection 选 All Deployments"; exit 1; }
    echo "health: ok" ;;
  401 | 302 | 307) echo "health: 由 Vercel 把门，没登录看不到，跳过" ;;
  *) echo "::error::/api/health 返回 $code"; exit 1 ;;
esac
