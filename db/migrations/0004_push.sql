-- 0004 推送订阅：每台加到主屏幕的设备一行
create table push_subscription (
  endpoint    text primary key, -- 浏览器厂商给的推送地址。拿到它就能给这台设备发消息，不要写进日志
  p256dh      text not null,
  auth        text not null,
  locale      text not null default 'ja' check (locale in ('ja', 'zh', 'en')),
  device      text, -- 页面上显示用，例如 iPhone
  created_at  timestamptz not null default now(),
  last_ok_at  timestamptz,
  failures    integer not null default 0
);
