// PSA 证书 → 卡主数据。
// 1. 卡上已经记了 PSA 的 SpecID：只认 SpecID。
// 2. 还没记：标签的 CardNumber 和 Variety 都精确对上才归卡。
// 都对不上就返回 undefined，证书照样存下，商品留在审核队列。

import type { PsaCert } from '@toreca/adapters';
import type { CardRow } from './repo.ts';

export function mapCertToCard(cert: PsaCert, cards: readonly CardRow[]): CardRow | undefined {
  if (cert.specId !== undefined) {
    const bySpec = cards.find((c) => c.psaSpecId === cert.specId);
    if (bySpec) return bySpec;
  }
  const no = norm(cert.cardNumber);
  if (!no) return undefined;
  const variety = norm(cert.variety);
  const exact = cards.filter(
    (c) =>
      // SpecID 已知而且不一样，标签再像也不是同一版
      (c.psaSpecId === undefined || cert.specId === undefined) &&
      norm(c.psaCardNumber) === no &&
      norm(c.psaVariety) === variety,
  );
  return exact.length === 1 ? exact[0] : undefined;
}

function norm(s: string | undefined): string {
  return (s ?? '').normalize('NFKC').replace(/^#/, '').replace(/\s+/g, ' ').trim().toUpperCase();
}
