#!/usr/bin/env bash
# 按文件名顺序执行 db/migrations/*.sql，已执行过的跳过。
#   migrate.sh           执行
#   migrate.sh --check   只检查：有没执行的迁移就列出来，退出码 3（worker 启动前用，不写库）
set -euo pipefail
: "${DATABASE_URL:?DATABASE_URL is required}"
cd "$(dirname "$0")/.."

sql() { psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -q -tA -c "$1"; }

if [[ "${1:-}" == "--check" ]]; then
  applied="$(sql "select coalesce(to_regclass('schema_migrations')::text, '')")"
  [[ -n "$applied" ]] && applied="$(sql "select name from schema_migrations")"
  pending=0
  for f in db/migrations/*.sql; do
    grep -qxF "$(basename "$f")" <<< "$applied" || { echo "pending: $(basename "$f")"; pending=1; }
  done
  [[ "$pending" == 0 ]] || exit 3
  exit 0
fi

sql "create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())"

for f in db/migrations/*.sql; do
  name="$(basename "$f")"
  [[ "$(sql "select 1 from schema_migrations where name = '$name'")" == "1" ]] && continue
  echo "applying $name"
  # lock_timeout：拿不到锁就失败重来，不要一直堵着网页的查询
  psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -q --single-transaction \
    -c "set local lock_timeout = '15s'" \
    -f "$f" \
    -c "insert into schema_migrations (name) values ('$name')"
done
