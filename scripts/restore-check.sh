#!/usr/bin/env bash
# 恢复演练（计划第 9 节）：把 R2 上最新的备份恢复进一个空库，核对关键表的行数。
# 由 .github/workflows/restore-check.yml 每月运行；RESTORE_DATABASE_URL 必须指向一个临时空库。
set -euo pipefail
: "${RESTORE_DATABASE_URL:?}" "${R2_ENDPOINT:?}" "${R2_BUCKET:?}" "${R2_ACCESS_KEY_ID:?}" "${R2_SECRET_ACCESS_KEY:?}"

export AWS_ACCESS_KEY_ID="$R2_ACCESS_KEY_ID" AWS_SECRET_ACCESS_KEY="$R2_SECRET_ACCESS_KEY" AWS_DEFAULT_REGION=auto
export AWS_REQUEST_CHECKSUM_CALCULATION=when_required AWS_RESPONSE_CHECKSUM_VALIDATION=when_required

latest="$(aws s3 ls "s3://$R2_BUCKET/backups/" --endpoint-url "$R2_ENDPOINT" | awk '{print $4}' | grep '^toreca-' | sort | tail -1)"
if [[ -z "$latest" ]]; then
  echo "no backup found in s3://$R2_BUCKET/backups/" >&2
  exit 1
fi
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
aws s3 cp "s3://$R2_BUCKET/backups/$latest" "$tmp/backup.sql.gz" --endpoint-url "$R2_ENDPOINT" --only-show-errors

# 托管库的备份里可能有本地没有的扩展或角色设置，个别语句失败不中断，最后按行数判断
gunzip -c "$tmp/backup.sql.gz" | psql "$RESTORE_DATABASE_URL" -q -v ON_ERROR_STOP=0 > "$tmp/restore.log" 2>&1 || true
errors="$(grep -c '^ERROR' "$tmp/restore.log" || true)"

count() { psql "$RESTORE_DATABASE_URL" -tAc "select count(*) from $1" 2>/dev/null || echo 0; }
cards="$(count card)"
skus="$(count sku)"
labels="$(count review_label)"
listings="$(count listing)"

echo "backup=$latest cards=$cards skus=$skus listings=$listings review_labels=$labels restore_errors=$errors"
if [[ -n "${GITHUB_STEP_SUMMARY:-}" ]]; then
  {
    echo "### 恢复演练"
    echo "| 备份 | card | sku | listing | review_label | 恢复时报错 |"
    echo "| --- | --- | --- | --- | --- | --- |"
    echo "| $latest | $cards | $skus | $listings | $labels | $errors |"
  } >> "$GITHUB_STEP_SUMMARY"
fi
if [[ "$errors" -gt 0 ]]; then
  grep '^ERROR' "$tmp/restore.log" | head -10 >&2
fi
[[ "$cards" -gt 0 && "$skus" -gt 0 ]]
