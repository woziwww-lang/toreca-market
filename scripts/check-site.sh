#!/usr/bin/env bash
# 网站检查，由 worker.yml 每轮结束时跑。
#   1. 不登录请求数据接口，必须是 401。不是 401 就说明登录没配好，或者谁都能看
#   2. /api/health 必须 200
set -euo pipefail
: "${SITE_URL:?}"

status() { curl -sS -m 20 --retry 2 -o /dev/null -w '%{http_code}' -H 'sec-fetch-site: same-origin' "$SITE_URL$1"; }

code="$(status /api/v1/watches)"
case "$code" in
  401) echo "login: ok (401)" ;;
  2*) echo "::error::不登录就能读到数据"; exit 1 ;;
  503) echo "::error::登录没配好（GOOGLE_CLIENT_ID 等 4 个变量），或数据库连不上"; exit 1 ;;
  *) echo "::error::/api/v1/watches 返回 $code"; exit 1 ;;
esac

code="$(status /api/health)"
[[ "$code" == "200" ]] || { echo "::error::/api/health 返回 $code"; exit 1; }
echo "health: ok"
