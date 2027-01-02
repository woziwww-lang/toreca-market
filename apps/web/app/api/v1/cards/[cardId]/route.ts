import { getCard } from '@toreca/search';
import { readId, route } from '@/lib/server/http.ts';

export const dynamic = 'force-dynamic';

export const GET = route(async (_request, ctx, params) => getCard(ctx, readId(params['cardId'])));
