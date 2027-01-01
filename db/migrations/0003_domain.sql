-- 0003 卡牌领域模型（计划「卡牌领域模型」一节）
--
-- 只加不删：旧列（card.variant、card.set_code、ebay_listing 表）先留着，下一个版本再清理，
-- 这样线上旧页面在新版替换之前照常能用。
-- 评级档位的定义和 packages/core/src/grading.ts 一致，两边要一起改。

-- ---------- 评级公司与档位 ----------

create table grader (
  code    text primary key,
  name    text not null,
  country text not null,
  sort    smallint not null
);
insert into grader (code, name, country, sort) values
  ('PSA', 'Professional Sports Authenticator', 'US', 1),
  ('BGS', 'Beckett Grading Services', 'US', 2),
  ('CGC', 'CGC Cards', 'US', 3),
  ('ARS', 'ARS鑑定', 'JP', 4),
  ('TAG', 'TAG Grading', 'US', 5),
  ('SGC', 'SGC', 'US', 6),
  ('RAW', '未鑑定', '-', 99);

-- 档位 = 分数 + 限定词。同是 10 分，不同档位价格差几倍，不能混在一起算。
-- rank 越大越好，只在同一家公司内比较。
create table grade_scale (
  grader     text not null references grader,
  grade_code text not null, -- '10'、'9-OC'、'10-PLUS'、'AUTH'；裸卡是 'RAW'
  grade      numeric(3, 1),
  qualifier  text,
  label      text not null, -- 页面上显示的写法
  rank       smallint not null,
  primary key (grader, grade_code),
  unique nulls not distinct (grader, grade, qualifier)
);

insert into grade_scale (grader, grade_code, label, rank) values ('RAW', 'RAW', '未鑑定', 0);

-- 整数档：全部公司
insert into grade_scale (grader, grade_code, grade, label, rank)
select g.code, n::text, n, g.code || ' ' || n, n * 10
from grader g, generate_series(1, 10) n
where g.code <> 'RAW';

-- 半分档：PSA 到 8.5，ARS 没有，其余到 9.5
insert into grade_scale (grader, grade_code, grade, label, rank)
select g.code, (n + 0.5)::text, n + 0.5, g.code || ' ' || (n + 0.5), n * 10 + 5
from grader g, generate_series(1, 9) n
where g.code not in ('RAW', 'ARS') and not (g.code = 'PSA' and n = 9);

-- 满分以上。BGS 的 10 本身就是 Pristine（9.5 才是 Gem Mint），再往上只有 Black Label。
insert into grade_scale (grader, grade_code, grade, qualifier, label, rank) values
  ('BGS', '10-BLACK_LABEL', 10, 'BLACK_LABEL', 'BGS 10 Black Label', 110),
  ('CGC', '10-PRISTINE', 10, 'PRISTINE', 'CGC Pristine 10', 110),
  ('CGC', '10-PERFECT', 10, 'PERFECT', 'CGC Perfect 10（旧标）', 111),
  ('SGC', '10-PRISTINE', 10, 'PRISTINE', 'SGC Pristine 10', 110),
  ('TAG', '10-PRISTINE', 10, 'PRISTINE', 'TAG Pristine 10', 110),
  ('ARS', '10-PLUS', 10, 'PLUS', 'ARS 10+', 110);
update grade_scale set label = 'BGS 10 Pristine' where grader = 'BGS' and grade_code = '10';

-- PSA 的瑕疵限定词，出现在 1–9 分
insert into grade_scale (grader, grade_code, grade, qualifier, label, rank)
select 'PSA', s.grade_code || '-' || q, s.grade, q, 'PSA ' || s.grade_code || ' (' || q || ')', s.rank - 1
from grade_scale s, unnest(array['OC', 'ST', 'PD', 'OF', 'MK', 'MC']) q
where s.grader = 'PSA' and s.qualifier is null and s.grade <= 9;

-- 只鉴定真伪、不给分
insert into grade_scale (grader, grade_code, qualifier, label, rank)
select code, 'AUTH', 'AUTH', code || ' Authentic', 1 from grader where code <> 'RAW';

-- ---------- 规格：加档位外键和裸卡品相 ----------

alter table sku drop constraint sku_grader_check;
alter table sku add constraint sku_grader_fk foreign key (grader) references grader;
alter table sku add column grade_code text not null generated always as (
  case
    when grader = 'RAW' then 'RAW'
    when grade is null then coalesce(qualifier, '')
    when qualifier is null then trim_scale(grade)::text
    else trim_scale(grade)::text || '-' || qualifier
  end
) stored;
-- 外键保证不会出现这家公司没有的档位（PSA 9.5、ARS 9.5……）
alter table sku add constraint sku_grade_fk foreign key (grader, grade_code) references grade_scale;

-- 裸卡按 メルカリ 的 A–D 品相分规格；空 = 卖家没写（不明）
alter table sku add column condition text check (condition in ('A', 'B', 'C', 'D'));
alter table sku add constraint sku_condition_raw_only check (condition is null or grader = 'RAW');
alter table sku drop constraint sku_card_id_grader_grade_qualifier_key;
alter table sku add constraint sku_identity unique nulls not distinct (card_id, grader, grade, qualifier, condition);

alter table cert drop constraint cert_grader_check;
alter table cert add constraint cert_grader_fk foreign key (grader) references grader;
alter table listing drop constraint listing_cert_grader_check;
alter table listing add constraint listing_cert_grader_fk foreign key (cert_grader) references grader;

-- ---------- 稀有度、系列、角色 ----------

-- 按游戏的稀有度。标题解析从这里读代码（in_title），不写死在程序里。
-- 单个字母的代码在标题里太容易误认，in_title = false。
create table rarity (
  game     text not null check (game in ('lycee', 'dbfw')),
  code     text not null,
  sort     smallint not null, -- 越大越稀有
  in_title boolean not null default true,
  verified boolean not null default false, -- 是否已对照官方说明
  primary key (game, code)
);
insert into rarity (game, code, sort, in_title) values
  ('lycee', 'SSP', 60, true), ('lycee', 'SP', 50, true), ('lycee', 'KR', 40, true), ('lycee', 'SR', 30, true),
  ('lycee', 'PR', 25, true), ('lycee', 'R', 20, false), ('lycee', 'U', 10, false), ('lycee', 'C', 5, false),
  ('dbfw', 'SCR', 60, true), ('dbfw', 'SR', 40, true), ('dbfw', 'PR', 25, true), ('dbfw', 'L', 20, false),
  ('dbfw', 'R', 20, false), ('dbfw', 'UC', 10, false), ('dbfw', 'C', 5, false);

-- 产品（补充包、礼盒、活动配布）。名称和发售日对照官方之后再把 verified 改成 true。
create table product (
  product_id   bigint generated always as identity primary key,
  game         text not null check (game in ('lycee', 'dbfw')),
  code         text not null, -- 我们自己的短代码，例如 nexton4.0
  name_ja      text not null,
  name_zh      text,
  name_en      text,
  kind         text not null check (kind in ('booster', 'starter', 'set', 'promo', 'event')),
  release_date date,
  verified     boolean not null default false,
  unique (game, code)
);

-- 角色（一张卡可以有多个）。名字的各种写法都放这里，搜「冬桦」「Touka」能找到所有冬樺的卡。
create table character (
  character_id bigint generated always as identity primary key,
  name_ja      text not null unique,
  kana         text,
  name_zh      text,
  name_en      text,
  verified     boolean not null default false
);

-- ---------- 卡：把一个 variant 字段拆成几类属性 ----------

alter table card add column card_type text not null default 'card' check (card_type in ('card', 'energy_marker', 'marker'));
alter table card add column product_id bigint references product;
alter table card add column base_no text;       -- 去掉后缀的卡号：LO-6408-S → LO-6408，同一张卡的各版本靠它串起来
alter table card add column is_parallel boolean not null default false; -- パラレル（★）
alter table card add column finish text check (finish in ('FOIL'));     -- 加工：箔押し（无サイン）
alter table card add column signature_kind text check (signature_kind in ('FOIL_STAMPED', 'AUTOGRAPH')); -- 箔押しサイン / 直筆サイン
alter table card add column signer text;        -- 谁签的（声优、画师）
alter table card add column distribution text not null default 'PACK'
  check (distribution in ('PACK', 'SET', 'PROMO', 'TOP_PRIZE', 'TWO_LOSS_AWARD', 'EVENT')); -- 出处
alter table card add column illustrator text;
alter table card add column name_en text;
alter table card add column search_terms_ja text; -- 去日本平台搜这张卡时用的日文关键词
alter table card add column psa_spec_id bigint;   -- PSA 的 SpecID，有 token 之后回填，比标签文字可靠

alter table card add constraint card_rarity_fk foreign key (game, rarity) references rarity (game, code);
create index card_base_idx on card (game, base_no);
create unique index card_psa_spec_idx on card (psa_spec_id) where psa_spec_id is not null;

create table card_character (
  card_id      bigint not null references card on delete cascade,
  character_id bigint not null references character on delete restrict,
  position     smallint not null default 1,
  primary key (card_id, character_id)
);
create index card_character_char_idx on card_character (character_id);

-- 旧数据转换。全新的库里这时还没有卡，下面都是空操作，由种子直接写新列。
insert into product (game, code, name_ja, kind) values
  ('lycee', 'nexton4.0', 'ネクストン 4.0', 'booster'),
  ('lycee', 'lycee-festa', 'リセフェスタ 配布品', 'event'),
  ('dbfw', '1st-anniversary-set', '1st ANNIVERSARY SET', 'set');

update card set
  base_no = regexp_replace(card_no, '^(LO-[0-9]{4})-[A-Z]$', '\1'),
  card_type = case when card_no ~ '^E-[0-9]+$' then 'energy_marker' when card_no like 'MARKER-%' then 'marker' else 'card' end,
  is_parallel = variant is not distinct from 'PARALLEL',
  finish = case when variant = 'FOIL' then 'FOIL' end,
  signature_kind = case variant when 'FOIL_SIGNATURE' then 'FOIL_STAMPED' when 'AUTOGRAPH' then 'AUTOGRAPH' end,
  distribution = case
    when variant in ('TOP_PRIZE', 'TWO_LOSS_AWARD') then variant
    when set_code = '1st-anniversary-set' then 'SET'
    else 'PACK' end;
-- E-99 出自哪个产品还没核实，先不填
update card c set product_id = p.product_id
from product p
where p.game = c.game
  and p.code = case c.set_code when 'lycee-festa-tokyo' then 'lycee-festa' else c.set_code end;

-- 唯一性改成看新属性：同一卡号可以既是パラレル又带サイン
alter table card drop constraint card_game_card_no_variant_lang_key;
alter table card add constraint card_identity
  unique nulls not distinct (game, card_no, lang, is_parallel, finish, signature_kind, distribution);

-- ---------- 商品 ----------

alter table listing drop constraint listing_status_check;
alter table listing add constraint listing_status_check check (status in ('active', 'sold', 'ended', 'removed', 'cancelled'));
-- 当前出价不是售价，拍卖中的商品不进「在售价」统计
alter table listing add column sale_format text not null default 'unknown' check (sale_format in ('fixed', 'auction', 'shop', 'unknown'));
alter table listing add column bid_count integer check (bid_count >= 0);
alter table listing add column shipping_included boolean; -- 空 = 不知道
alter table listing add column bundle_kind text not null default 'single' check (bundle_kind in ('single', 'consecutive', 'set', 'lot'));
alter table seller add column kind text not null default 'unknown' check (kind in ('individual', 'shop', 'unknown'));

-- 一条商品可以带几张证书（連番）
create table listing_cert (
  listing_id bigint not null references listing on delete cascade,
  grader     text not null references grader,
  cert_no    text not null,
  primary key (listing_id, grader, cert_no)
);
create index listing_cert_no_idx on listing_cert (grader, cert_no);
insert into listing_cert (listing_id, grader, cert_no)
select listing_id, coalesce(cert_grader, 'PSA'), cert_no from listing where cert_no is not null;

-- ---------- 价格 ----------

alter table price_point drop constraint price_point_kind_check;
alter table price_point add constraint price_point_kind_check check (kind in ('sold', 'ask', 'buy')); -- buy：卡店买取价
-- 比价按含运费的总价；不知道运费就标 unknown，页面写「运费未知」
alter table price_point add column price_basis text not null default 'unknown' check (price_basis in ('with_shipping', 'item_only', 'unknown'));
create index price_point_sold_idx on price_point (sku_id, ts desc) where kind = 'sold' and not outlier;

-- ---------- 预测要先攒的数据 ----------

-- 评级数量的历史：每周一行
create table pop_snapshot (
  sku_id     bigint not null references sku on delete cascade,
  day        date not null,
  pop_total  integer not null check (pop_total >= 0),
  pop_higher integer check (pop_higher >= 0),
  source     text not null default 'psa',
  primary key (sku_id, day, source)
);

-- 影响价格的事件：再版、赛事、动画联动、评级公司改规则。手动录入。
create table card_event (
  event_id     bigint generated always as identity primary key,
  day          date not null,
  kind         text not null check (kind in ('release', 'reprint', 'tournament', 'media', 'grading', 'other')),
  title        text not null,
  url          text,
  card_id      bigint references card on delete cascade,
  product_id   bigint references product on delete cascade,
  character_id bigint references character on delete cascade,
  created_at   timestamptz not null default now()
);
create index card_event_day_idx on card_event (day);

-- ---------- eBay 不再保存 ----------

delete from ebay_listing;
delete from job_state where job = 'ebay-sweep';
comment on table ebay_listing is '已停用：eBay 改成只实时查、不落库。下一个版本删除。';

-- ---------- 行情统计 ----------

-- 和旧版的区别：在售价只统计一口价和卡店售价，而且 48 小时内还看得到；另给出卡店买取价。
-- 旧列名全部保留，线上旧页面照常能查。
drop materialized view sku_stats;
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
  where l.status = 'active' and ls.role = 'single' and not l.is_bundle and l.bundle_kind = 'single'
    and l.sale_format in ('fixed', 'shop')
    and l.last_seen >= now() - interval '48 hours'
  group by ls.sku_id
),
auctions as (
  select ls.sku_id, count(*) as n_bidding
  from listing l
  join listing_sku ls using (listing_id)
  where l.status = 'active' and ls.role = 'single' and l.sale_format = 'auction'
    and l.last_seen >= now() - interval '48 hours'
  group by ls.sku_id
),
buys as (
  select sku_id, max(price_jpy) as buy_max, count(*) as buy_n
  from price_point
  where kind = 'buy' and ts >= now() - interval '30 days'
  group by sku_id
)
select s.sku_id,
       sold.sold_median_90d,
       coalesce(sold.sold_n_90d, 0) as sold_n_90d,
       last_sold.last_sold_price,
       last_sold.last_sold_at,
       asks.ask_min,
       asks.ask_median,
       coalesce(asks.n_active, 0) as n_active,
       coalesce(auctions.n_bidding, 0) as n_bidding,
       buys.buy_max,
       coalesce(buys.buy_n, 0) as buy_n,
       now() as refreshed_at
from sku s
left join sold using (sku_id)
left join last_sold using (sku_id)
left join asks using (sku_id)
left join auctions using (sku_id)
left join buys using (sku_id);

create unique index sku_stats_pk on sku_stats (sku_id);
