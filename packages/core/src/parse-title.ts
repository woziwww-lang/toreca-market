// 规则解析：从商品标题里抽卡号、评级、证书号、版本、打包与排除信号。
// 这是识别流水线的第一步（计划第 6 节），只做确定性规则，不调用模型。

import { normalizeTitle } from './normalize.ts';

export type Grader = 'PSA' | 'BGS' | 'CGC' | 'ARS' | 'RAW';

export type Variant =
  | 'FOIL_SIGNATURE' // 箔押しサイン
  | 'AUTOGRAPH' // 直筆サイン
  | 'FOIL' // 箔押し（无サイン）
  | 'PARALLEL' // パラレル / ★ / ALTERNATE ART
  | 'TOP_PRIZE' // 上位賞
  | 'TWO_LOSS_AWARD'; // 2敗賞

export interface ParsedTitle {
  normalized: string;
  cardNos: string[];
  grader?: Exclude<Grader, 'RAW'>;
  grade?: number;
  qualifier?: string;
  graderCount: number;
  certNos: string[];
  variants: Variant[];
  rarities: string[];
  isBundle: boolean;
  excluded: string[];
  lang?: 'JP' | 'EN';
}

const LYCEE_NO = /(?<![A-Z0-9])LO-(\d{4})(?:-([A-Z]))?(?![A-Z0-9])/gi;
const DBFW_MARKER_NO = /(?<![A-Z0-9-])E-(\d{2,3})(?![0-9])/gi;
const DBFW_CARD_NO = /(?<![A-Z0-9])(F[BSP]\d{2})-(\d{3})(?![0-9])/gi;
const GRADE = /(?<![A-Z])(PSA|BGS|CGC|ARS)\s*(10|[1-9](?:\.5)?)(?![0-9]|\.[0-9])/gi;
const AUTH = /(?<![A-Z])PSA\s*(?:AUTH|AUTHENTIC)(?![A-Z])/i;
const GRADER_WORD = /(?<![A-Z])(PSA|BGS|CGC|ARS)(?![A-Z])/gi;
const CERT = /(?<!\d)(\d{8,9})(?!\d)/g;
const RARITY = /(?<![A-Z])(SSP|SP|KR|SR|PR)(?![A-Z])/g;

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

export function parseTitle(raw: string): ParsedTitle {
  const normalized = normalizeTitle(raw);
  const upper = normalized.toUpperCase();

  const cardNos = unique([
    ...[...upper.matchAll(LYCEE_NO)].map((m) => (m[2] ? `LO-${m[1]}-${m[2]}` : `LO-${m[1]}`)),
    ...[...upper.matchAll(DBFW_MARKER_NO)].map((m) => `E-${m[1]}`),
    ...[...upper.matchAll(DBFW_CARD_NO)].map((m) => `${m[1]}-${m[2]}`),
  ]);

  const grades = [...upper.matchAll(GRADE)];
  const graderWords = unique([...upper.matchAll(GRADER_WORD)].map((m) => m[1] ?? ''));
  const result: ParsedTitle = {
    normalized,
    cardNos,
    graderCount: graderWords.length,
    certNos: [],
    variants: unique(VARIANT_RULES.filter(([re]) => re.test(normalized)).map(([, v]) => v)),
    rarities: unique([...upper.matchAll(RARITY)].map((m) => m[1] ?? '')),
    isBundle: false,
    excluded: EXCLUDE_RULES.filter(([re]) => re.test(normalized)).map(([, reason]) => reason),
  };

  // 有「箔押しサイン」时，「箔押し」不再单独算 FOIL；没有サイン时才算。
  if (/箔押し/.test(normalized) && !result.variants.includes('FOIL_SIGNATURE')) {
    result.variants.push('FOIL');
  }

  const first = grades[0];
  if (first) {
    result.grader = (first[1] ?? '').toUpperCase() as Exclude<Grader, 'RAW'>;
    result.grade = Number(first[2]);
  } else if (AUTH.test(upper)) {
    result.grader = 'PSA';
    result.qualifier = 'AUTH';
  }
  if (result.grader === 'BGS' && /BLACK\s*LABEL|ブラックラベル/i.test(normalized)) {
    result.qualifier = 'BLACK_LABEL';
  }

  // 证书号只在出现评级公司时才采信，避免把电话号码、商品编号当成证书号。
  if (result.grader) {
    result.certNos = unique([...normalized.matchAll(CERT)].map((m) => m[1] ?? ''));
  }

  result.isBundle =
    BUNDLE.test(normalized) || grades.length > 1 || result.cardNos.length > 1 || result.certNos.length > 1;

  if (result.excluded.includes('english_version')) {
    result.lang = 'EN';
  } else if (/日本語版|(?<![A-Z])JP(?![A-Z])|JAPANESE/i.test(normalized)) {
    result.lang = 'JP';
  }

  return result;
}

function unique<T>(xs: T[]): T[] {
  return [...new Set(xs)].filter((x) => x !== '');
}
