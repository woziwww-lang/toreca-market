-- 0002 采集 worker 需要的表和字段

-- PSA 标签与卡主数据的对应：证书返回的 CardNumber / Variety 精确匹配才自动归卡
alter table card add column psa_card_number text;
alter table card add column psa_variety text;
create index card_psa_idx on card (psa_card_number) where psa_card_number is not null;

-- 商品上的证书属于哪家评级公司；是否打包（打包商品不按证书自动归卡）
alter table listing add column cert_grader text check (cert_grader in ('PSA', 'BGS', 'CGC', 'ARS'));
alter table listing add column is_bundle boolean not null default false;

-- 定时任务状态：进程重启后按上次运行时间续上
create table job_state (
  job         text primary key,
  last_run_at timestamptz,
  last_ok_at  timestamptz,
  last_error  text,
  runs        integer not null default 0,
  failures    integer not null default 0
);

-- 各外部 API 当天（UTC）已用次数：日配额跨进程重启也不超
create table api_usage (
  source text not null,
  day    date not null,
  calls  integer not null default 0,
  primary key (source, day)
);
