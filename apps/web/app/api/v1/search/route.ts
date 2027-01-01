import { normalizeQuery, searchCards, ServiceError } from '@toreca/search';
import { route } from '@/lib/server/http.ts';

export const dynamic = 'force-dynamic';

export const GET = route(async (request, ctx) => {
  const q = normalizeQuery(new URL(request.url).searchParams.get('q') ?? '');
  if (q.length < 2) throw new ServiceError('invalid_input', 'query too short');
  const { cards } = await searchCards(ctx.db, q);
  return { query: q, cards };
});
