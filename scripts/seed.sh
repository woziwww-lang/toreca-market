#!/usr/bin/env bash
# 导入 db/seed/*.sql（可重复执行）。
set -euo pipefail
: "${DATABASE_URL:?DATABASE_URL is required}"
cd "$(dirname "$0")/.."
for f in db/seed/*.sql; do
  echo "seeding $(basename "$f")"
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q --single-transaction -f "$f"
done
