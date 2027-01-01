#!/usr/bin/env bash
# 每晚备份（计划第 4、9 节）：pg_dump → gzip → R2，保留 30 天。
# 由 .github/workflows/backup.yml 每天运行；本地也可以手动跑。
# 需要 aws CLI（R2 兼容 S3 API）。PG_DUMP 可指定与服务器主版本一致的 pg_dump。
set -euo pipefail
: "${DATABASE_URL:?}" "${R2_ENDPOINT:?}" "${R2_BUCKET:?}" "${R2_ACCESS_KEY_ID:?}" "${R2_SECRET_ACCESS_KEY:?}"

export AWS_ACCESS_KEY_ID="$R2_ACCESS_KEY_ID" AWS_SECRET_ACCESS_KEY="$R2_SECRET_ACCESS_KEY" AWS_DEFAULT_REGION=auto
# 新版 AWS CLI 默认附带的校验和头 R2 不一定支持，只在必要时才算
export AWS_REQUEST_CHECKSUM_CALCULATION=when_required AWS_RESPONSE_CHECKSUM_VALIDATION=when_required
PG_DUMP="${PG_DUMP:-pg_dump}"

stamp="$(date -u +%Y-%m-%dT%H%MZ)"
file="toreca-$stamp.sql.gz"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

"$PG_DUMP" "$DATABASE_URL" --no-owner --no-privileges | gzip -9 > "$tmp/$file"
aws s3 cp "$tmp/$file" "s3://$R2_BUCKET/backups/$file" --endpoint-url "$R2_ENDPOINT" --only-show-errors

# 删除 30 天前的备份
cutoff="$(date -u -d '30 days ago' +%Y-%m-%d)"
aws s3 ls "s3://$R2_BUCKET/backups/" --endpoint-url "$R2_ENDPOINT" | awk '{print $4}' | while read -r key; do
  day="${key#toreca-}"; day="${day:0:10}"
  if [[ -n "$day" && "$day" < "$cutoff" ]]; then
    aws s3 rm "s3://$R2_BUCKET/backups/$key" --endpoint-url "$R2_ENDPOINT" --only-show-errors
  fi
done
# 记一行，/api/ready 靠它判断备份是不是太久没跑
psql "$DATABASE_URL" -X -q -v ON_ERROR_STOP=1 -c "insert into job_state (job, last_run_at, last_ok_at, runs) values ('backup', now(), now(), 1)
  on conflict (job) do update set last_run_at = now(), last_ok_at = now(), last_error = null, runs = job_state.runs + 1"
echo "backup ok: $file ($(du -h "$tmp/$file" | cut -f1))"
