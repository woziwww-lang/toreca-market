// PSA 证书 → 卡主数据：只在标签的 CardNumber 和 Variety 都精确对上时归卡。
// 对不上就返回 undefined，证书照样存下，商品留在审核队列。

import type { PsaCert } from '@toreca/adapters';
import type { CardRow } from './repo.ts';

export function mapCertToCard(cert: PsaCert, cards: readonly CardRow[]): CardRow | undefined {
  const no = norm(cert.cardNumber);
  if (!no) return undefined;
  const variety = norm(cert.variety);
  const candidates = cards.filter((c) => norm(c.psaCardNumber) === no);
  const exact = candidates.filter((c) => norm(c.psaVariety) === variety);
  return exact.length === 1 ? exact[0] : undefined;
}

function norm(s: string | undefined): string {
  return (s ?? '').normalize('NFKC').replace(/^#/, '').replace(/\s+/g, ' ').trim().toUpperCase();
}
