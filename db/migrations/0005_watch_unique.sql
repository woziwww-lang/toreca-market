-- 同一张卡的同一个等级只关注一次。页面上连点两下「关注」也不会多出一条。
delete from watch a using watch b
where a.user_id = b.user_id and a.sku_id = b.sku_id and a.watch_id > b.watch_id;
alter table watch add constraint watch_user_sku_key unique (user_id, sku_id);
