// 自动入库判定（计划第 6 节第 7 步）：用规则打分，不用模型自报的置信度。
// 只有两种情况自动入库：证书核验通过；或「卡号精确 + 评级解析成功 + 没有冲突」。
// 其余进人工审核；被排除的（オリパ、英文版等）记为未匹配，不丢弃。

import type { Grader, ParsedTitle, Variant } from './parse-title.ts';

export interface CardRecord {
  cardId: number;
  cardNo: string;
  rarity?: string;
  variant?: Variant;
  lang: 'JP' | 'EN';
}

export interface SkuTarget {
  cardId: number;
  grader: Grader;
  grade?: number;
  qualifier?: string;
}

export interface CertVerification {
  cardId: number;
  grader: Exclude<Grader, 'RAW'>;
  grade?: number;
  qualifier?: string;
}

export type Decision =
  | { kind: 'auto'; reason: 'cert_verified' | 'rule_exact'; target: SkuTarget }
  | { kind: 'review'; reasons: string[]; candidates: number[] }
  | { kind: 'unmatched'; reasons: string[] };

export function decide(
  parsed: ParsedTitle,
  cards: readonly CardRecord[],
  cert?: CertVerification,
): Decision {
  if (parsed.excluded.length > 0) {
    return { kind: 'unmatched', reasons: parsed.excluded.map((r) => `excluded:${r}`) };
  }

  if (cert && !parsed.isBundle) {
    return {
      kind: 'auto',
      reason: 'cert_verified',
      target: { cardId: cert.cardId, grader: cert.grader, grade: cert.grade, qualifier: cert.qualifier },
    };
  }

  const reasons: string[] = [];
  if (parsed.isBundle) reasons.push('bundle');
  if (parsed.cardNos.length === 0) reasons.push('no_card_no');
  if (parsed.cardNos.length > 1) reasons.push('multiple_card_nos');
  if (parsed.graderCount > 1) reasons.push('multiple_graders');
  if (parsed.grader && parsed.grade === undefined && parsed.qualifier === undefined) reasons.push('grade_unparsed');

  const cardNo = parsed.cardNos.length === 1 ? parsed.cardNos[0] : undefined;
  const byNo = cardNo ? cards.filter((c) => c.cardNo === cardNo && c.lang !== 'EN') : [];
  if (cardNo && byNo.length === 0) reasons.push('unknown_card_no');

  const candidates = pickByVariant(byNo, parsed.variants);
  if (byNo.length > 1 && candidates.length !== 1) reasons.push('ambiguous_variant');
  const chosen = candidates.length === 1 ? candidates[0] : byNo.length === 1 ? byNo[0] : undefined;
  if (chosen && conflicts(chosen, parsed.variants)) reasons.push('variant_conflict');
  if (chosen?.rarity && parsed.rarities.length > 0 && !parsed.rarities.includes(chosen.rarity)) {
    reasons.push('rarity_conflict');
  }

  if (reasons.length === 0 && chosen) {
    return {
      kind: 'auto',
      reason: 'rule_exact',
      target: {
        cardId: chosen.cardId,
        grader: parsed.grader ?? 'RAW',
        grade: parsed.grade,
        qualifier: parsed.qualifier,
      },
    };
  }
  return { kind: 'review', reasons, candidates: (candidates.length > 0 ? candidates : byNo).map((c) => c.cardId) };
}

// 同一卡号下有多个版本（如 E-99 普通与 E-99 パラレル）时，按标题里的版本词挑。
// 标题没写版本词就不猜：パラレル 卖家漏写「★」很常见，猜成普通版会污染价格。
function pickByVariant(cards: readonly CardRecord[], variants: readonly Variant[]): CardRecord[] {
  if (cards.length <= 1) return [...cards];
  return cards.filter((c) => c.variant !== undefined && variants.includes(c.variant));
}

// 标题里出现与卡主数据互斥的版本词，就判冲突（例：卡号是箔押しサイン版，标题写着直筆サイン）。
const EXCLUSIVE: ReadonlyArray<Variant> = ['FOIL_SIGNATURE', 'AUTOGRAPH', 'PARALLEL'];

function conflicts(card: CardRecord, variants: readonly Variant[]): boolean {
  const titleExclusive = variants.filter((v) => EXCLUSIVE.includes(v));
  if (titleExclusive.length === 0) return false;
  if (card.variant === undefined) return true;
  return titleExclusive.some((v) => v !== card.variant);
}
