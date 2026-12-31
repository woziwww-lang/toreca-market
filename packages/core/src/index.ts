export { normalizeTitle } from './normalize.ts';
export { parseTitle } from './parse-title.ts';
export type { Grader, Variant, ParsedTitle } from './parse-title.ts';
export { decide } from './match.ts';
export type { CardRecord, SkuTarget, CertVerification, Decision } from './match.ts';
export { median, mad, outlierWindow, outlierFlags, fitGroupPrior, shrinkEstimate } from './stats.ts';
export type { Sale, GroupPrior, Estimate } from './stats.ts';
export { relateByCert } from './dedup.ts';
export type { CertListing, CertRelation } from './dedup.ts';
