-- 初始卡主数据：从此前的购买调研整理，verified = false，
-- 必须对照官方卡表逐张校对后再改成 true（计划第 11 节 G0）。
-- 可重复执行。产品、稀有度、评级档位在迁移 0003 里。

-- variant 和 set_code 是旧列，只为线上旧页面保留，下一个版本删除；新程序只看后面的属性列。
insert into card (game, set_code, product_id, card_type, card_no, base_no, rarity, variant,
                  is_parallel, finish, signature_kind, distribution, name_ja, name_zh, notes)
select v.game, v.set_code, p.product_id, v.card_type, v.card_no, v.base_no, v.rarity, v.variant,
       v.is_parallel, v.finish, v.signature_kind, v.distribution, v.name_ja, v.name_zh, v.notes
from (values
  ('lycee', 'nexton4.0', 'nexton4.0', 'card', 'LO-6408-S', 'LO-6408', 'SP', 'FOIL_SIGNATURE', false, null, 'FOIL_STAMPED', 'PACK', 'Scarlet・斑鳩・ウィスタリア', '斑鸠', 'PSA 标签 #6408 NEX-SP SIGNATURE；注意与直筆サイン版区分'),
  ('lycee', 'nexton4.0', 'nexton4.0', 'card', 'LO-6408', 'LO-6408', 'SR', null, false, null, null, 'PACK', 'Scarlet・斑鳩・ウィスタリア', '斑鸠', '易混淆：同卡号无后缀的 SR'),
  ('lycee', 'nexton4.0', 'nexton4.0', 'card', 'LO-6470-K', 'LO-6470', 'KR', null, false, null, null, 'PACK', 'Scarlet・斑鳩・ウィスタリア', '斑鸠', '易混淆：常与 SP 连番打包出售；角色名待校对'),
  ('lycee', 'nexton4.0', 'nexton4.0', 'card', 'LO-6467-K', 'LO-6467', 'KR', null, false, null, null, 'PACK', '御所院冬樺「世間知らずな愛されお嬢様」', '冬桦', 'PSA 标签 #6467 NEX-KIRA RARE'),
  ('lycee', 'nexton4.0', 'nexton4.0', 'card', 'LO-6468-K', 'LO-6468', 'KR', null, false, null, null, 'PACK', '御所院冬樺「あざらし財閥の令嬢」', '冬桦', '易混淆：素卡价远低于 LO-6467-K；角色名待校对'),
  ('lycee', 'nexton4.0', 'nexton4.0', 'card', 'LO-6460-V', 'LO-6460', 'PR', 'TOP_PRIZE', false, null, null, 'TOP_PRIZE', '柳木叶夢「日和山温泉の温泉小町」', '叶梦', '上位賞；PSA 标签 #6460 NEX-OFFICIAL EVENT TOP PRIZE'),
  ('lycee', 'nexton4.0', 'nexton4.0', 'card', 'LO-6406-X', 'LO-6406', 'SSP', 'FOIL', false, 'FOIL', null, 'PACK', '柳木叶夢「明るく前向きなギャル」', '叶梦', 'SSP 箔押し'),
  ('lycee', 'lycee-festa-tokyo', 'lycee-festa', 'marker', 'MARKER-LF-TOKYO-2LOSS', 'MARKER-LF-TOKYO-2LOSS', null, 'TWO_LOSS_AWARD', false, null, null, 'TWO_LOSS_AWARD', '柳木叶夢 カード置き場マーカー', '叶梦', '没有官方卡号，此卡号为自定义；目前只见过 BGS、ARS'),
  ('dbfw', '1st-anniversary-set', '1st-anniversary-set', 'energy_marker', 'E-32', 'E-32', null, null, false, null, null, 'SET', 'エナジーマーカー 神龍', '神龙', 'PSA 标签需带 JP，英文版没有'),
  ('dbfw', 'energy-marker', null, 'energy_marker', 'E-99', 'E-99', null, null, false, null, null, 'PACK', 'エナジーマーカー 神龍', '神龙', '易混淆：同卡号有 パラレル 版'),
  ('dbfw', 'energy-marker', null, 'energy_marker', 'E-99', 'E-99', null, 'PARALLEL', true, null, null, 'PACK', 'エナジーマーカー 神龍 ★', '神龙', 'PSA 标签 ALTERNATE ART')
) as v(game, set_code, product_code, card_type, card_no, base_no, rarity, variant, is_parallel, finish, signature_kind, distribution, name_ja, name_zh, notes)
left join product p on p.game = v.game and p.code = v.product_code
on conflict do nothing;

insert into card_alias (card_id, alias, lang)
select c.card_id, a.alias, a.lang
from card c
join (values
  ('LO-6408-S', 'スカーレット 斑鳩 SP サイン', 'ja'),
  ('LO-6408-S', '斑鸠 SP 箔签', 'zh'),
  ('LO-6408-S', 'Scarlet Ikaruga Wistaria SP Signature', 'en'),
  ('LO-6467-K', '御所院 冬樺 KR', 'ja'),
  ('LO-6467-K', 'Touka Goshoin Kira Rare', 'en'),
  ('LO-6460-V', '柳木 叶夢 上位賞', 'ja'),
  ('LO-6460-V', 'Kanon Yanagi Top Prize', 'en'),
  ('LO-6406-X', '柳木 叶夢 SSP', 'ja'),
  ('E-32', '神龍 エナジーマーカー 1st Anniversary', 'ja'),
  ('E-32', 'Shenron Energy Marker', 'en')
) as a(card_no, alias, lang) on a.card_no = c.card_no and not c.is_parallel
on conflict do nothing;

-- 关注卡的 PSA 10 规格和裸卡规格
insert into sku (card_id, grader, grade)
select card_id, 'PSA', 10 from card where game in ('lycee', 'dbfw') and card_no <> 'MARKER-LF-TOKYO-2LOSS'
on conflict do nothing;
insert into sku (card_id, grader)
select card_id, 'RAW' from card
on conflict do nothing;
insert into sku (card_id, grader, grade)
select card_id, g.grader, 10 from card, (values ('BGS'), ('ARS')) as g(grader)
where card_no = 'MARKER-LF-TOKYO-2LOSS'
on conflict do nothing;

-- 关注列表（≤ 30 张，计划第 1 节）
insert into watch (sku_id)
select s.sku_id
from sku s join card c using (card_id)
where s.grader = 'PSA' and s.grade = 10
  and c.card_no in ('LO-6408-S', 'LO-6467-K', 'LO-6460-V', 'LO-6406-X', 'E-32', 'E-99')
  and not exists (select 1 from watch w where w.sku_id = s.sku_id);
