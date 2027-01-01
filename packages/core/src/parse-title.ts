// 规则解析：从商品标题里抽卡号、评级、证书号、版本、打包与排除信号。
// 这是识别流水线的第一步（计划第 6 节），只做确定性规则，不调用模型。
//
// 原则：宁可交给人确认，也不猜。标题里只要出现评级字样，就不会被当成裸卡；
// 读不出档位时 gradeIssue 会写明原因，decide() 据此转人工。

import { normalizeTitle } from './normalize.ts';
import { GRADING_COMPANIES, PSA_DEFECTS, isValidGrade } from './grading.ts';
import type { GradeQualifier, GradingCompany, RawCondition } from './grading.ts';

export type Variant =
  | 'FOIL_SIGNATURE' // 箔押しサイン
  | 'AUTOGRAPH' // 直筆サイン
  | 'FOIL' // 箔押し（无サイン）
  | 'PARALLEL' // パラレル / ★ / ALTERNATE ART
  | 'TOP_PRIZE' // 上位賞
  | 'TWO_LOSS_AWARD'; // 2敗賞

export type GradeIssue =
  | 'grade_unparsed' // 有评级字样，读不出档位
  | 'grade_invalid' // 这家公司没有这个档位（PSA 9.5 之类）
  | 'grade_aspirational'; // 「PSA10 狙い」「PSA10 相当」：还没评级

export interface ParsedTitle {
  normalized: string;
  cardNos: string[];
  grader?: GradingCompany;
  grade?: number;
  qualifier?: GradeQualifier;
  gradeIssue?: GradeIssue;
  graderCount: number;
  certNos: string[];
  condition?: RawCondition;
  variants: Variant[];
  rarities: string[];
  isBundle: boolean;
  excluded: string[];
  lang?: 'JP' | 'EN';
}

export interface ParseOptions {
  // 标题里要认的稀有度代码，来自数据库 rarity 表（in_title = true）。不传就用默认值。
  rarities?: readonly string[];
}

export const DEFAULT_TITLE_RARITIES: readonly string[] = ['SSP', 'SP', 'KR', 'SR', 'PR'];

const LYCEE_NO = /(?<![A-Z0-9])LO-(\d{4})(?:-([A-Z]))?(?![A-Z0-9])/gi;
const DBFW_MARKER_NO = /(?<![A-Z0-9-])E-(\d{2,3})(?![0-9])/gi;
const DBFW_CARD_NO = /(?<![A-Z0-9])(F[BSP]\d{2})-(\d{3})(?![0-9])/gi;

const COMPANY = GRADING_COMPANIES.join('|');
// 公司名和分数之间允许出现的词：「PSA鑑定 10」「PSA GEM MINT 10」「CGC PRISTINE 10」「ARS鑑定品 10+」
const BETWEEN = String.raw`(?:[\s:・/#-]|鑑定(?:済み?|品|書)?|グレード|評価|GRADED?|GEM\s*(?:MINT|MT)|MINT|NM-MT|NM|PRISTINE|PERFECT|BLACK\s*LABEL|ブラックラベル)*`;
const GRADE = new RegExp(
  String.raw`(?<![A-Z])(${COMPANY})(${BETWEEN})(10|[1-9](?:\.5)?)(?![0-9]|\.[0-9]|\s*(?:枚|点|%))(\s*(?:\+|PLUS(?![A-Z])|プラス))?`,
  'gi',
);
const GRADER_WORD = new RegExp(String.raw`(?<![A-Z])(${COMPANY})(?![A-Z])`, 'gi');
// 没写公司名，但明说是评级卡
const GRADED_WORD = /鑑定品|鑑定済|鑑定書付|GRADED|スラブ|SLAB/i;
const UNGRADED_WORD = /未鑑定|鑑定なし|鑑定無し|UNGRADED/i;
const AUTH = new RegExp(String.raw`(?<![A-Z])(${COMPANY})\s*(?:AUTHENTIC|AUTH|AU)(?![A-Z])`, 'i');
// 「PSA10 狙い」「PSA10 級」：卖家的期望，不是评级结果
const ASPIRATIONAL = new RegExp(
  String.raw`(?<![A-Z])(?:${COMPANY})${BETWEEN}(?:10|[1-9](?:\.5)?)?\+?\s*の?\s*(?:狙い|狙え|候補|相当|級|クラス|レベル|基準|提出|出せば|可能性|いけ|行け|取れ)`,
  'i',
);
const CERT = /(?<!\d)(\d{8,9})(?!\d)/g;
const CONDITION = /状態\s*[:：]?\s*([A-D])(?![A-Z0-9])|(?<![A-Z0-9])([A-D])\s*ランク|ランク\s*[:：]?\s*([A-D])(?![A-Z0-9])/;

const VARIANT_RULES: ReadonlyArray<[RegExp, Variant]> = [
  [/箔押しサイン|NEX-SP SIGNATURE/i, 'FOIL_SIGNATURE'],
  [/直筆サイン|直筆|AUTOGRAPH/i, 'AUTOGRAPH'],
  [/パラレル|★|ALTERNATE ART|ALT ART/i, 'PARALLEL'],
  [/上位賞|TOP PRIZE/i, 'TOP_PRIZE'],
  [/2敗賞|2 LOSS AWARD/i, 'TWO_LOSS_AWARD'],
];

const BUNDLE = /連番|セット売り|まとめ|(?<![0-9])([2-9]|[1-9][0-9])\s*(?:枚|点)(?:セット)?/;

const EXCLUDE_RULES: ReadonlyArray<[RegExp, string]> = [
  [/オリパ/, 'original_pack'],
  [/抽選/, 'lottery'],
  [/ケースのみ|スリーブのみ|空箱/, 'accessory_only'],
  [/プロキシ|PROXY/i, 'proxy'],
  [/英語版|海外版|ENGLISH|(?<![A-Z])EN版/i, 'english_version'],
];

export function parseTitle(raw: string, opts: ParseOptions = {}): ParsedTitle {
  const normalized = normalizeTitle(raw);
  const upper = normalized.toUpperCase();

  const cardNos = unique([
    ...[...upper.matchAll(LYCEE_NO)].map((m) => (m[2] ? `LO-${m[1]}-${m[2]}` : `LO-${m[1]}`)),
    ...[...upper.matchAll(DBFW_MARKER_NO)].map((m) => `E-${m[1]}`),
    ...[...upper.matchAll(DBFW_CARD_NO)].map((m) => `${m[1]}-${m[2]}`),
  ]);

  const grading = parseGrading(upper);
  const result: ParsedTitle = {
    normalized,
    cardNos,
    ...grading.result,
    graderCount: grading.graderCount,
    certNos: [],
    variants: unique(VARIANT_RULES.filter(([re]) => re.test(normalized)).map(([, v]) => v)),
    rarities: unique([...upper.matchAll(rarityRegex(opts.rarities ?? DEFAULT_TITLE_RARITIES))].map((m) => m[1] ?? '')),
    isBundle: false,
    excluded: EXCLUDE_RULES.filter(([re]) => re.test(normalized)).map(([, reason]) => reason),
  };

  // 有「箔押しサイン」时，「箔押し」不再单独算 FOIL；没有サイン时才算。
  if (/箔押し/.test(normalized) && !result.variants.includes('FOIL_SIGNATURE')) {
    result.variants.push('FOIL');
  }

  // 证书号只在出现评级公司时才采信，避免把电话号码、商品编号当成证书号。
  if (result.grader) {
    result.certNos = unique([...normalized.matchAll(CERT)].map((m) => m[1] ?? ''));
  } else if (!result.gradeIssue) {
    const c = CONDITION.exec(upper);
    const condition = c?.[1] ?? c?.[2] ?? c?.[3];
    if (condition) result.condition = condition as RawCondition;
  }

  result.isBundle =
    BUNDLE.test(normalized) || grading.gradeMentions > 1 || result.cardNos.length > 1 || result.certNos.length > 1;

  if (result.excluded.includes('english_version')) {
    result.lang = 'EN';
  } else if (/日本語版|(?<![A-Z])JP(?![A-Z])|JAPANESE/i.test(normalized)) {
    result.lang = 'JP';
  }

  return result;
}

interface Grading {
  result: Pick<ParsedTitle, 'grader' | 'grade' | 'qualifier' | 'gradeIssue'>;
  graderCount: number;
  gradeMentions: number;
}

function parseGrading(upper: string): Grading {
  const mentions = [...upper.matchAll(GRADE)];
  const companies = unique([...upper.matchAll(GRADER_WORD)].map((m) => m[1] ?? ''));
  const counts = { graderCount: companies.length, gradeMentions: mentions.length };

  if (ASPIRATIONAL.test(upper)) return { result: { gradeIssue: 'grade_aspirational' }, ...counts };

  const first = mentions[0];
  if (first) {
    const grader = first[1] as GradingCompany;
    const grade = Number(first[3]);
    const qualifier = findQualifier(upper, grader, grade, first);
    const result: Grading['result'] = { grader, grade, ...(qualifier ? { qualifier } : {}) };
    if (!isValidGrade(grader, grade, qualifier)) result.gradeIssue = 'grade_invalid';
    return { result, ...counts };
  }

  const auth = AUTH.exec(upper);
  if (auth) return { result: { grader: auth[1] as GradingCompany, qualifier: 'AUTH' }, ...counts };

  // 有公司名但读不出档位；或者没写公司名但明说是评级卡
  const company = companies[0] as GradingCompany | undefined;
  if (UNGRADED_WORD.test(upper) && !company) return { result: {}, ...counts };
  if (company) return { result: { grader: company, gradeIssue: 'grade_unparsed' }, ...counts };
  if (GRADED_WORD.test(upper)) return { result: { gradeIssue: 'grade_unparsed' }, ...counts };
  return { result: {}, ...counts };
}

function findQualifier(
  upper: string,
  grader: GradingCompany,
  grade: number,
  m: RegExpExecArray | RegExpMatchArray,
): GradeQualifier | undefined {
  if (m[4]) return 'PLUS';
  if (grade === 10) {
    if (grader === 'BGS') return /BLACK\s*LABEL|ブラックラベル/.test(upper) ? 'BLACK_LABEL' : undefined;
    if (grader === 'CGC' && /PERFECT|パーフェクト/.test(upper)) return 'PERFECT';
    if (grader === 'CGC' || grader === 'SGC' || grader === 'TAG') {
      return /PRISTINE|プリスティン/.test(upper) ? 'PRISTINE' : undefined;
    }
    return undefined;
  }
  if (grader === 'PSA') {
    // 只认紧跟在分数后面的限定词：PSA9 (OC)、PSA 9 OC
    const rest = upper.slice((m.index ?? 0) + m[0].length);
    const q = new RegExp(String.raw`^\s*[(\[]?\s*(${PSA_DEFECTS.join('|')})(?![A-Z])`).exec(rest);
    return q?.[1] as GradeQualifier | undefined;
  }
  return undefined;
}

const rarityCache = new Map<string, RegExp>();

function rarityRegex(codes: readonly string[]): RegExp {
  const key = codes.join('|');
  let re = rarityCache.get(key);
  if (!re) {
    // 长的放前面，SSP 才不会先被 SP 吃掉
    const alt = [...codes].sort((a, b) => b.length - a.length).map((c) => c.replace(/[^A-Z0-9]/gi, '\\$&')).join('|');
    re = alt ? new RegExp(String.raw`(?<![A-Z])(${alt})(?![A-Z])`, 'g') : /(?!)/g;
    rarityCache.set(key, re);
  }
  return re;
}

function unique<T>(xs: T[]): T[] {
  return [...new Set(xs)].filter((x) => x !== '');
}
