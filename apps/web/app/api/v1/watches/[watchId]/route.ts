import { removeWatch } from '@toreca/search';
import { readId, route } from '@/lib/server/http.ts';

export const dynamic = 'force-dynamic';

export const DELETE = route(async (_request, ctx, params) => removeWatch(ctx, readId(params['watchId'])));
