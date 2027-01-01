// 评级公司、档位、裸卡品相。数据库里的 grader / grade_scale 表和这里是同一套定义（db/migrations/0003_domain.sql）。
//
// 档位 = 分数 + 限定词，拼成 gradeCode，例如 PSA '10'、PSA '9-OC'、ARS '10-PLUS'、CGC '10-PRISTINE'。
// 同是 10 分，不同档位的价格差几倍，不能混在一起算行情：
//   BGS  10 就是 Pristine（9.5 才是 Gem Mint），再往上只有 Black Label（四项小分都是 10）
//   CGC、SGC、TAG  10 是 Gem Mint，Pristine 10 是更高的一档
//   ARS  10 之上还有 10+
//   PSA  只有一个 10；OC、ST 等是瑕疵限定词，出现在 10 以下

export type Grader = 'PSA' | 'BGS' | 'CGC' | 'SGC' | 'TAG' | 'ARS' | 'RAW';
export type GradingCompany = Exclude<Grader, 'RAW'>;

export const GRADING_COMPANIES: readonly GradingCompany[] = ['PSA', 'BGS', 'CGC', 'SGC', 'TAG', 'ARS'];

// メルカリ 的 A–D 品相；没写的不猜，留空表示「不明」
export type RawCondition = 'A' | 'B' | 'C' | 'D';

export type GradeQualifier =
  | 'PLUS' // ARS 10+
  | 'PRISTINE' // CGC / SGC / TAG 10
  | 'PERFECT' // CGC 早期的 Perfect 10（已停发）
  | 'BLACK_LABEL' // BGS 10
  | 'AUTH' // 只鉴定真伪，不给分
  | 'OC' // 偏心
  | 'ST' // 污渍
  | 'PD' // 印刷缺陷
  | 'OF' // 失焦
  | 'MK' // 有书写痕迹
  | 'MC'; // 裁切错误

export const PSA_DEFECTS: readonly GradeQualifier[] = ['OC', 'ST', 'PD', 'OF', 'MK', 'MC'];

const HALF_POINTS: Readonly<Record<GradingCompany, (g: number) => boolean>> = {
  PSA: (g) => g >= 1.5 && g <= 8.5, // PSA 没有 9.5
  BGS: (g) => g >= 1.5 && g <= 9.5,
  CGC: (g) => g >= 1.5 && g <= 9.5,
  SGC: (g) => g >= 1.5 && g <= 9.5,
  TAG: (g) => g >= 1.5 && g <= 9.5,
  ARS: () => false, // ARS 只有整数档
};

const TOP_TIER: Readonly<Record<GradingCompany, readonly GradeQualifier[]>> = {
  PSA: [],
  BGS: ['BLACK_LABEL'],
  CGC: ['PRISTINE', 'PERFECT'],
  SGC: ['PRISTINE'],
  TAG: ['PRISTINE'],
  ARS: ['PLUS'],
};

// 这家公司有没有这个档位。没有的（例如 PSA 9.5）说明标题写错或者读错了，交给人看。
export function isValidGrade(grader: GradingCompany, grade: number | undefined, qualifier?: string): boolean {
  if (grade === undefined) return qualifier === 'AUTH';
  if (grade < 1 || grade > 10) return false;
  if (!Number.isInteger(grade) && !(grade * 2 === Math.trunc(grade * 2) && HALF_POINTS[grader](grade))) return false;
  if (qualifier === undefined) return true;
  if (grade === 10) return (TOP_TIER[grader] as readonly string[]).includes(qualifier);
  return grader === 'PSA' && (PSA_DEFECTS as readonly string[]).includes(qualifier);
}

// 和 sku.grade_code 生成列的算法一致
export function gradeCode(grader: Grader, grade?: number, qualifier?: string): string {
  if (grader === 'RAW') return 'RAW';
  return [grade === undefined ? undefined : String(grade), qualifier].filter(Boolean).join('-');
}
