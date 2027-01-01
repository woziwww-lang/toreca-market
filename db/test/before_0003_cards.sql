-- 测试用：0003 之前的种子（2027-01-01 生产库里的数据就是它导入的）。只给 scripts/test-upgrade.sh 用，不要改。
-- 初始卡主数据：从此前的购买调研整理，verified = false，
-- 必须对照官方卡表逐张校对后再改成 true（计划第 11 节 G0）。
-- 可重复执行。

insert into card (game, set_code, card_no, rarity, variant, name_ja, name_zh, notes) values
  ('lycee', 'nexton4.0', 'LO-6408-S', 'SP', 'FOIL_SIGNATURE', 'Scarlet・斑鳩・ウィスタリア', '斑鸠', 'PSA 标签 #6408 NEX-SP SIGNATURE；注意与直筆サイン版区分'),
  ('lycee', 'nexton4.0', 'LO-6408', 'SR', null, 'Scarlet・斑鳩・ウィスタリア', '斑鸠', '易混淆：同卡号无后缀的 SR'),
  ('lycee', 'nexton4.0', 'LO-6470-K', 'KR', null, 'Scarlet・斑鳩・ウィスタリア', '斑鸠', '易混淆：常与 SP 连番打包出售；角色名待校对'),
  ('lycee', 'nexton4.0', 'LO-6467-K', 'KR', null, '御所院冬樺「世間知らずな愛されお嬢様」', '冬桦', 'PSA 标签 #6467 NEX-KIRA RARE'),
  ('lycee', 'nexton4.0', 'LO-6468-K', 'KR', null, '御所院冬樺「あざらし財閥の令嬢」', '冬桦', '易混淆：素卡价远低于 LO-6467-K；角色名待校对'),
  ('lycee', 'nexton4.0', 'LO-6460-V', 'PR', 'TOP_PRIZE', '柳木叶夢「日和山温泉の温泉小町」', '叶梦', '上位賞；PSA 标签 #6460 NEX-OFFICIAL EVENT TOP PRIZE'),
  ('lycee', 'nexton4.0', 'LO-6406-X', 'SSP', 'FOIL', '柳木叶夢「明るく前向きなギャル」', '叶梦', 'SSP 箔押し'),
  ('lycee', 'lycee-festa-tokyo', 'MARKER-LF-TOKYO-2LOSS', null, 'TWO_LOSS_AWARD', '柳木叶夢 カード置き場マーカー', '叶梦', '没有官方卡号，此卡号为自定义；目前只见过 BGS、ARS'),
  ('dbfw', '1st-anniversary-set', 'E-32', null, null, 'エナジーマーカー 神龍', '神龙', 'PSA 标签需带 JP，英文版没有'),
  ('dbfw', 'energy-marker', 'E-99', null, null, 'エナジーマーカー 神龍', '神龙', '易混淆：同卡号有 パラレル 版'),
  ('dbfw', 'energy-marker', 'E-99', null, 'PARALLEL', 'エナジーマーカー 神龍 ★', '神龙', 'PSA 标签 ALTERNATE ART')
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
) as a(card_no, alias, lang) on a.card_no = c.card_no and c.variant is distinct from 'PARALLEL'
on conflict do nothing;

-- 关注卡的 PSA 10 规格和素卡规格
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
-- PSA 标签对应（来自此前看到的实物标签），随卡主数据一起校对。可重复执行。
update card set psa_card_number = '6408', psa_variety = 'NEX-SP SIGNATURE' where card_no = 'LO-6408-S';
update card set psa_card_number = '6467', psa_variety = 'NEX-KIRA RARE' where card_no = 'LO-6467-K';
update card set psa_card_number = '6460', psa_variety = 'NEX-OFFICIAL EVENT TOP PRIZE' where card_no = 'LO-6460-V';
update card set psa_card_number = 'E-32', psa_variety = null where card_no = 'E-32';
update card set psa_card_number = 'E-99', psa_variety = 'ALTERNATE ART' where card_no = 'E-99' and variant = 'PARALLEL';
