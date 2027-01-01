// 自动入库判定（计划第 6 节第 7 步）：用规则打分，不用模型自报的置信度。
// 只有两种情况自动入库：证书核验通过；或「卡号精确 + 评级解析成功 + 没有冲突」。
// 其余进人工审核；被排除的（オリパ、英文版等）记为未匹配，不丢弃。

import type { Grader, GradingCompany, RawCondition } from './grading.ts';
import type { ParsedTitle, Variant } from './parse-title.ts';

export interface CardRecord {
  cardId: number;
  cardNo: string;
  rarity?: string;
  // 这张卡区别于同号普通版的全部特征。一张卡可以同时是パラレル、箔押しサイン、上位賞。
  traits: readonly Variant[];
  lang: 'JP' | 'EN';
}

export interface SkuTarget {
  cardId: number;
  grader: Grader;
  grade?: number;
  qualifier?: string;
  condition?: RawCondition; // 只有裸卡有
}

export interface CertVerification {
  cardId: number;
  grader: GradingCompany;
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
    // 卖家写的和证书对不上：可能是写错，也可能是拿别的证书号冒充，交给人看
    const mismatch = certMismatch(parsed, cert, cards);
    if (mismatch.length > 0) return { kind: 'review', reasons: mismatch, candidates: [cert.cardId] };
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
  if (parsed.gradeIssue) reasons.push(parsed.gradeIssue);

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
        ...(parsed.grader === undefined && parsed.condition ? { condition: parsed.condition } : {}),
      },
    };
  }
  return { kind: 'review', reasons, candidates: (candidates.length > 0 ? candidates : byNo).map((c) => c.cardId) };
}

// 同一卡号下有多个版本（如 E-99 普通与 E-99 パラレル）时，按标题里的版本词挑：
// 卡的特征要全部在标题里出现，取特征最多的那张。
// 标题没写版本词就不猜：パラレル 卖家漏写「★」很常见，猜成普通版会污染价格。
function pickByVariant(cards: readonly CardRecord[], variants: readonly Variant[]): CardRecord[] {
  if (cards.length <= 1) return [...cards];
  const fits = cards.filter((c) => c.traits.length > 0 && c.traits.every((t) => variants.includes(t)));
  const most = Math.max(0, ...fits.map((c) => c.traits.length));
  return fits.filter((c) => c.traits.length === most);
}

// 标题里出现这张卡没有的版本词，就判冲突（例：卡号是箔押しサイン版，标题写着直筆サイン）。
const EXCLUSIVE: ReadonlyArray<Variant> = ['FOIL_SIGNATURE', 'AUTOGRAPH', 'PARALLEL'];

function conflicts(card: CardRecord, variants: readonly Variant[]): boolean {
  return variants.some((v) => EXCLUSIVE.includes(v) && !card.traits.includes(v));
}

function certMismatch(parsed: ParsedTitle, cert: CertVerification, cards: readonly CardRecord[]): string[] {
  const reasons: string[] = [];
  if (parsed.grader !== undefined && parsed.grader !== cert.grader) reasons.push('cert_grader_conflict');
  else if (parsed.grade !== undefined && cert.grade !== undefined && parsed.grade !== cert.grade) {
    reasons.push('cert_grade_conflict');
  }
  const card = cards.find((c) => c.cardId === cert.cardId);
  if (card && parsed.cardNos.length === 1 && parsed.cardNos[0] !== card.cardNo && !isBaseNo(parsed.cardNos[0], card.cardNo)) {
    reasons.push('cert_card_conflict');
  }
  return reasons;
}

// 卖家常把 LO-6408-S 写成 LO-6408（PSA 标签上也只有 6408），这不算对不上
function isBaseNo(written: string | undefined, cardNo: string): boolean {
  return written !== undefined && cardNo.startsWith(`${written}-`);
}
