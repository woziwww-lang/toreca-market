-- 0001 初始 schema（计划第 4 节）
-- 价格的最小单位是 sku：一张卡 × 评级公司 × 分数 × 限定词。
-- 日文模糊搜索先用自带的 pg_trgm；pgvector 等到做图片向量时再加（后续迁移）。

create extension if not exists pg_trgm;

-- 卡片主数据：人工校对，来源是官方卡表
create table card (
  card_id      bigint generated always as identity primary key,
  game         text not null check (game in ('lycee', 'dbfw')),
  set_code     text not null,
  card_no      text not null,
  rarity       text,
  variant      text check (variant in ('FOIL_SIGNATURE', 'AUTOGRAPH', 'FOIL', 'PARALLEL', 'TOP_PRIZE', 'TWO_LOSS_AWARD')),
  lang         text not null default 'JP' check (lang in ('JP', 'EN')),
  name_ja      text not null,
  name_zh      text,
  release_date date,
  verified     boolean not null default false, -- 是否已对照官方卡表校对
  notes        text,
  created_at   timestamptz not null default now(),
  unique nulls not distinct (game, card_no, variant, lang)
);

create table card_alias (
  card_id bigint not null references card on delete cascade,
  alias   text not null,
  lang    text,
  origin  text not null default 'manual' check (origin in ('manual', 'llm', 'shop')),
  primary key (card_id, alias)
);
create index card_alias_trgm on card_alias using gin (alias gin_trgm_ops);
create index card_name_trgm on card using gin (name_ja gin_trgm_ops);

create table sku (
  sku_id    bigint generated always as identity primary key,
  card_id   bigint not null references card on delete restrict,
  grader    text not null check (grader in ('PSA', 'BGS', 'CGC', 'ARS', 'RAW')),
  grade     numeric(3, 1) check (grade between 1 and 10),
  qualifier text, -- OC / MK / AUTH / BLACK_LABEL 等
  unique nulls not distinct (card_id, grader, grade, qualifier),
  check (grader <> 'RAW' or (grade is null and qualifier is null))
);

-- PSA 证书核验结果，永久缓存
create table cert (
  grader      text not null check (grader in ('PSA', 'BGS', 'CGC', 'ARS')),
  cert_no     text not null,
  sku_id      bigint references sku,
  label_text  text,
  pop_total   integer,
  pop_higher  integer,
  raw         jsonb,
  verified_at timestamptz not null default now(),
  primary key (grader, cert_no)
);

-- 卖家：只存平台公开昵称和公开评价数，不跨平台关联同一个人
create table seller (
  seller_key   text primary key, -- hash(source + 平台内 ID)
  source       text not null,
  display_name text,
  rating       numeric(5, 2),
  n_ratings    integer,
  updated_at   timestamptz not null default now()
);

-- 各平台的一条商品（不含 eBay，eBay 见 ebay_listing）
create table listing (
  listing_id     bigint generated always as identity primary key,
  source         text not null check (source <> 'ebay_browse'),
  source_item_id text not null,
  collected_via  text not null check (collected_via in ('api', 'public_page', 'extension', 'licensed', 'manual')),
  personal_only  boolean generated always as (collected_via = 'extension') stored,
  url            text not null,
  title          text not null,
  price          numeric(12, 2) not null,
  currency       char(3) not null default 'JPY',
  price_jpy      integer not null check (price_jpy > 0),
  shipping_jpy   integer,
  status         text not null check (status in ('active', 'sold', 'ended', 'removed')),
  first_seen     timestamptz not null,
  last_seen      timestamptz not null,
  sold_at_min    timestamptz, -- 成交时间存区间：最后一次看到在售 ~ 第一次看到售出
  sold_at_max    timestamptz,
  cert_no        text,
  is_resale      boolean not null default false,
  seller_key     text references seller,
  match_status   text not null default 'pending' check (match_status in ('pending', 'auto', 'review', 'accepted', 'unmatched')),
  match_reasons  text[] not null default '{}',
  snapshot_key   text, -- R2 里的原始快照
  created_at     timestamptz not null default now(),
  unique (source, source_item_id),
  check (first_seen <= last_seen),
  check (sold_at_min is null or sold_at_max is null or sold_at_min <= sold_at_max),
  check (status <> 'sold' or sold_at_max is not null)
);
create index listing_status_idx on listing (status, last_seen);
create index listing_cert_idx on listing (cert_no) where cert_no is not null;
create index listing_review_idx on listing (match_status) where match_status = 'review';

-- 一条商品对应一个或多个规格（连番、打包）
create table listing_sku (
  listing_id bigint not null references listing on delete cascade,
  sku_id     bigint not null references sku,
  qty        integer not null default 1 check (qty > 0),
  role       text not null default 'single' check (role in ('single', 'bundle_part')),
  primary key (listing_id, sku_id)
);

-- 只追加：上架、改价、售出、下架
create table listing_event (
  listing_id bigint not null references listing on delete cascade,
  ts         timestamptz not null,
  type       text not null check (type in ('listed', 'price_changed', 'sold', 'ended', 'removed')),
  price_jpy  integer,
  primary key (listing_id, ts, type)
);

-- 价格时间序列：成交点来自售出事件，报价点来自上架和改价事件；按月分区
create table price_point (
  sku_id        bigint not null references sku,
  ts            timestamptz not null,
  listing_id    bigint not null,
  kind          text not null check (kind in ('sold', 'ask')),
  price_jpy     integer not null check (price_jpy > 0),
  source        text not null check (source <> 'ebay_browse'),
  collected_via text not null,
  weight        real not null default 1,
  outlier       boolean not null default false,
  primary key (sku_id, ts, listing_id, kind)
) partition by range (ts);

-- 2025-01 起按月建分区（オークファン 回填约 2 年），之后由定时任务每月补建
do $$
declare
  m date := date '2025-01-01';
begin
  while m < date '2028-01-01' loop
    execute format(
      'create table price_point_%s partition of price_point for values from (%L) to (%L)',
      to_char(m, 'YYYY_MM'), m, (m + interval '1 month')::date
    );
    m := (m + interval '1 month')::date;
  end loop;
end $$;
create table price_point_default partition of price_point default;

-- eBay：只展示。不进 price_point、sku_stats 或任何模型特征（许可协议）；
-- fetched_at 超过 6 小时不显示，下架即删。
create table ebay_listing (
  item_id         text primary key,
  sku_id          bigint references sku,
  title           text not null,
  price           numeric(12, 2),
  currency        char(3),
  url             text not null,
  image_url       text,
  seller_username text,
  item_created_at timestamptz,
  fetched_at      timestamptz not null
);
create index ebay_listing_fetched_idx on ebay_listing (fetched_at);

-- 人工审核结果，也是评测集；无法重建，必须备份
create table review_label (
  listing_id     bigint primary key references listing on delete cascade,
  decision       text not null check (decision in ('accept', 'reject', 'unmatched')),
  decided_sku_id bigint references sku,
  reviewer       text not null default 'me',
  decided_at     timestamptz not null default now(),
  check (decision <> 'accept' or decided_sku_id is not null)
);

create table watch (
  watch_id      bigint generated always as identity primary key,
  user_id       text not null default 'me',
  sku_id        bigint not null references sku,
  max_price_jpy integer,
  channels      text[] not null default '{webpush}',
  created_at    timestamptz not null default now()
);

create table fx_rate (
  day    date not null,
  pair   text not null check (pair in ('USDJPY', 'CNYJPY')),
  rate   numeric(14, 6) not null,
  source text not null,
  primary key (day, pair)
);

-- 参考价误差记录：每来一笔新成交，记下当时的估计值，供 G2 和将来评估
create table estimate_log (
  sku_id       bigint not null references sku,
  listing_id   bigint not null references listing,
  estimated_at timestamptz not null,
  estimate_jpy integer,
  low_jpy      integer,
  high_jpy     integer,
  n_used       integer not null,
  actual_jpy   integer not null,
  primary key (sku_id, listing_id)
);

-- 每个 adapter 的健康度，页面改版能第一时间发现
create table source_health (
  source           text not null,
  window_start     timestamptz not null,
  ok               integer not null default 0,
  failed           integer not null default 0,
  null_field_ratio real,
  primary key (source, window_start)
);

-- 统计：成交和报价分开；每小时 refresh materialized view concurrently sku_stats
create materialized view sku_stats as
with sold as (
  select sku_id,
         percentile_cont(0.5) within group (order by price_jpy) as sold_median_90d,
         count(*) as sold_n_90d
  from price_point
  where kind = 'sold' and not outlier and ts >= now() - interval '90 days'
  group by sku_id
),
last_sold as (
  select distinct on (sku_id) sku_id, price_jpy as last_sold_price, ts as last_sold_at
  from price_point
  where kind = 'sold'
  order by sku_id, ts desc
),
asks as (
  select ls.sku_id,
         min(l.price_jpy) as ask_min,
         percentile_cont(0.5) within group (order by l.price_jpy) as ask_median,
         count(*) as n_active
  from listing l
  join listing_sku ls using (listing_id)
  where l.status = 'active' and ls.role = 'single'
  group by ls.sku_id
)
select s.sku_id,
       sold.sold_median_90d,
       coalesce(sold.sold_n_90d, 0) as sold_n_90d,
       last_sold.last_sold_price,
       last_sold.last_sold_at,
       asks.ask_min,
       asks.ask_median,
       coalesce(asks.n_active, 0) as n_active,
       now() as refreshed_at
from sku s
left join sold using (sku_id)
left join last_sold using (sku_id)
left join asks using (sku_id);

create unique index sku_stats_pk on sku_stats (sku_id);
