import { listWatches } from '@toreca/search';
import { route } from '@/lib/server/http.ts';

export const dynamic = 'force-dynamic';

export const GET = route(async (_request, ctx) => ({ items: await listWatches(ctx) }));
