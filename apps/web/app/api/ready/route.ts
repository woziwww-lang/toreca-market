import { getReadiness, readVapid } from '@toreca/search';
import { route } from '@/lib/server/http.ts';

export const dynamic = 'force-dynamic';

export const GET = route((_request, ctx) =>
  getReadiness(ctx, {
    braveConfigured: Boolean(process.env['BRAVE_API_KEY']),
    braveMonthlyLimit: Number(process.env['BRAVE_MONTHLY_LIMIT'] || '950'),
    pushConfigured: readVapid(process.env) !== null,
  }),
);
