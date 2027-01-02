import { addWatch, listWatches, WatchInput } from '@toreca/search';
import { readJson, route } from '@/lib/server/http.ts';

export const dynamic = 'force-dynamic';

export const GET = route(async (_request, ctx) => ({ items: await listWatches(ctx) }));
export const POST = route(async (request, ctx) => addWatch(ctx, await readJson(request, WatchInput)));
