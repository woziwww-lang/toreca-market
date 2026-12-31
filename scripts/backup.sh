#!/usr/bin/env bash
# 每晚备份（计划第 4、9 节）：pg_dump → gzip → R2，保留 30 天。
# 卡主数据和审核标签无法重建，每月还要做一次恢复演练（见 README）。
# 需要 aws CLI（R2 兼容 S3 API）。
set -euo pipefail
: "${DATABASE_URL:?}" "${R2_ENDPOINT:?}" "${R2_BUCKET:?}" "${R2_ACCESS_KEY_ID:?}" "${R2_SECRET_ACCESS_KEY:?}"

export AWS_ACCESS_KEY_ID="$R2_ACCESS_KEY_ID" AWS_SECRET_ACCESS_KEY="$R2_SECRET_ACCESS_KEY" AWS_DEFAULT_REGION=auto
stamp="$(date -u +%Y-%m-%dT%H%MZ)"
file="toreca-$stamp.sql.gz"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

pg_dump "$DATABASE_URL" --no-owner --no-privileges | gzip -9 > "$tmp/$file"
aws s3 cp "$tmp/$file" "s3://$R2_BUCKET/backups/$file" --endpoint-url "$R2_ENDPOINT"

# 删除 30 天前的备份
cutoff="$(date -u -d '30 days ago' +%Y-%m-%d)"
aws s3 ls "s3://$R2_BUCKET/backups/" --endpoint-url "$R2_ENDPOINT" | awk '{print $4}' | while read -r key; do
  day="${key#toreca-}"; day="${day:0:10}"
  if [[ -n "$day" && "$day" < "$cutoff" ]]; then
    aws s3 rm "s3://$R2_BUCKET/backups/$key" --endpoint-url "$R2_ENDPOINT"
  fi
done
echo "backup ok: $file"
