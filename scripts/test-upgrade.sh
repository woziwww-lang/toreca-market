#!/usr/bin/env bash
# 检查「有旧数据的库升级上来」和「全新建的库」结果一致（只在 CI 和本地用）。
# DATABASE_URL 指向已经 migrate + seed 过的全新库；这里另建一个 upgrade_test 库走升级路径。
set -euo pipefail
: "${DATABASE_URL:?}"
cd "$(dirname "$0")/.."

up_url="${DATABASE_URL%/*}/upgrade_test"
run() { psql "$1" -X -q -v ON_ERROR_STOP=1 "${@:2}"; }

run "$DATABASE_URL" -c "drop database if exists upgrade_test" -c "create database upgrade_test"
run "$up_url" --single-transaction \
  -f db/migrations/0001_init.sql -f db/migrations/0002_worker.sql -f db/test/before_0003_cards.sql
run "$up_url" -c "create table schema_migrations (name text primary key, applied_at timestamptz not null default now())" \
  -c "insert into schema_migrations (name) values ('0001_init.sql'), ('0002_worker.sql')"

ids="select md5(string_agg(s.sku_id || ':' || s.card_id || ':' || s.grader || ':' || coalesce(s.grade::text, ''), ',' order by s.sku_id)) from sku s"
before="$(run "$up_url" -tA -c "$ids")"
DATABASE_URL="$up_url" bash scripts/migrate.sh
DATABASE_URL="$up_url" bash scripts/seed.sh
after="$(run "$up_url" -tA -c "$ids")"
[[ "$before" == "$after" ]] || { echo "::error::升级改动了原有的规格"; exit 1; }

facts="
select c.card_no, c.is_parallel, c.card_type, p.code, c.base_no, c.rarity, c.finish, c.signature_kind, c.distribution,
       c.search_terms_ja, c.psa_card_number, c.psa_variety,
       (select string_agg(ch.name_ja, ',' order by ch.name_ja) from card_character cc join character ch using (character_id) where cc.card_id = c.card_id),
       (select string_agg(s.grader || ':' || s.grade_code, ' ' order by s.grader, s.grade_code) from sku s where s.card_id = c.card_id),
       (select count(*) from watch w join sku s using (sku_id) where s.card_id = c.card_id)
from card c left join product p using (product_id) order by 1, 2"
diff <(run "$DATABASE_URL" -tA -c "$facts") <(run "$up_url" -tA -c "$facts")
echo "upgrade ok: $(run "$up_url" -tA -c "select (select count(*) from card) || ' cards, ' || (select count(*) from sku) || ' skus, ' || (select count(*) from watch) || ' watches'")"
run "$DATABASE_URL" -c "drop database upgrade_test"
