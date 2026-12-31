#!/usr/bin/env bash
# 按文件名顺序执行 db/migrations/*.sql，已执行过的跳过。
set -euo pipefail
: "${DATABASE_URL:?DATABASE_URL is required}"
cd "$(dirname "$0")/.."

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -c \
  "create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())"

for f in db/migrations/*.sql; do
  name="$(basename "$f")"
  applied="$(psql "$DATABASE_URL" -tA -c "select 1 from schema_migrations where name = '$name'")"
  if [[ "$applied" == "1" ]]; then
    continue
  fi
  echo "applying $name"
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q --single-transaction \
    -f "$f" \
    -c "insert into schema_migrations (name) values ('$name')"
done
