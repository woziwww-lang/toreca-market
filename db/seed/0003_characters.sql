-- 角色和日文搜索词。verified = false：读音和英文写法来自 PSA 标签和此前的调研，要对照官方校对。可重复执行。
insert into character (name_ja, kana, name_zh, name_en) values
  ('Scarlet・斑鳩・ウィスタリア', 'スカーレット・いかるが・ウィスタリア', '斑鸠', 'Scarlet Ikaruga Wistaria'),
  ('御所院冬樺', 'ごしょいん とうか', '冬桦', 'Touka Goshoin'),
  ('柳木叶夢', 'やなぎ かのん', '叶梦', 'Kanon Yanagi'),
  ('神龍', 'シェンロン', '神龙', 'Shenron')
on conflict do nothing;

insert into card_character (card_id, character_id)
select c.card_id, ch.character_id
from card c join character ch on strpos(c.name_ja, ch.name_ja) > 0
on conflict do nothing;

-- 去メルカリ、ヤフオク 搜这张卡时用的关键词：角色名 + 能区分版本的词。卖家不一定写卡号，所以不放卡号。
update card c set search_terms_ja = v.terms
from (values
  ('LO-6408-S', false, '斑鳩 SP リセ'),
  ('LO-6408', false, '斑鳩 SR リセ'),
  ('LO-6470-K', false, '斑鳩 KR リセ'),
  ('LO-6467-K', false, '御所院冬樺 KR'),
  ('LO-6468-K', false, '御所院冬樺 あざらし財閥の令嬢'),
  ('LO-6460-V', false, '柳木叶夢 上位賞'),
  ('LO-6406-X', false, '柳木叶夢 SSP'),
  ('MARKER-LF-TOKYO-2LOSS', false, '柳木叶夢 マーカー 2敗賞'),
  ('E-32', false, 'エナジーマーカー 神龍 E-32'),
  ('E-99', false, 'エナジーマーカー 神龍 E-99'),
  ('E-99', true, 'エナジーマーカー 神龍 E-99 パラレル')
) as v(card_no, is_parallel, terms)
where c.card_no = v.card_no and c.is_parallel = v.is_parallel and c.search_terms_ja is null;
