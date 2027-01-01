-- PSA 标签对应（来自此前看到的实物标签），随卡主数据一起校对。可重复执行。
update card set psa_card_number = '6408', psa_variety = 'NEX-SP SIGNATURE' where card_no = 'LO-6408-S';
update card set psa_card_number = '6467', psa_variety = 'NEX-KIRA RARE' where card_no = 'LO-6467-K';
update card set psa_card_number = '6460', psa_variety = 'NEX-OFFICIAL EVENT TOP PRIZE' where card_no = 'LO-6460-V';
update card set psa_card_number = 'E-32', psa_variety = null where card_no = 'E-32';
update card set psa_card_number = 'E-99', psa_variety = 'ALTERNATE ART' where card_no = 'E-99' and variant = 'PARALLEL';
