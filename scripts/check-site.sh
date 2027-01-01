#!/usr/bin/env bash
# 网站检查，由 worker.yml 每轮结束时跑。
#   1. 不带凭证请求首页，必须被 Vercel 的登录保护拦下（401，或跳到 vercel.com 登录）
#   2. CHECK_HEALTH=1 时，带自动化绕过密钥请求 /api/health，必须 200
set -euo pipefail
: "${SITE_URL:?}"

read -r code location < <(curl -sS -m 20 --retry 2 -o /dev/null -w '%{http_code} %{redirect_url}\n' "$SITE_URL/")
case "$code" in
  401) echo "login protection: ok (401)" ;;
  30[1278])
    if [[ "$location" == https://vercel.com/* ]]; then
      echo "login protection: ok (redirect to vercel.com)"
    else
      echo "::error::登录保护没有生效：首页不登录就能打开"
      exit 1
    fi
    ;;
  2*) echo "::error::登录保护没有生效：首页不登录就能打开"; exit 1 ;;
  *) echo "::error::网站返回 $code"; exit 1 ;;
esac

if [[ "${CHECK_HEALTH:-0}" == "1" ]]; then
  : "${VERCEL_BYPASS:?}"
  # 密钥走请求头，用 stdin 传给 curl，不出现在进程列表里
  code="$(curl -sS -m 20 --retry 2 -o /dev/null -w '%{http_code}' -K - "$SITE_URL/api/health" <<< "header = \"x-vercel-protection-bypass: $VERCEL_BYPASS\"")"
  [[ "$code" == "200" ]] || { echo "::error::/api/health 返回 $code"; exit 1; }
  echo "health: ok"
fi
