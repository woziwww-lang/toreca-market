import { deleteSubscription, EndpointInput, saveSubscription, SubscriptionInput } from '@toreca/search';
import { readJson, route } from '@/lib/server/http.ts';

export const dynamic = 'force-dynamic';

export const POST = route(async (request, ctx) => saveSubscription(ctx, await readJson(request, SubscriptionInput)));

export const DELETE = route(async (request, ctx) => deleteSubscription(ctx, (await readJson(request, EndpointInput)).endpoint));
