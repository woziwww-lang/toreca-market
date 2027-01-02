import { getReadiness, vapidStatus } from '@toreca/search';
import { readAccess } from '@/lib/server/auth.ts';
import { route } from '@/lib/server/http.ts';
import { appVersion } from '@/lib/server/version.ts';

export const dynamic = 'force-dynamic';

export const GET = route(async (_request, ctx) => ({
  ...(await getReadiness(ctx, {
    braveConfigured: Boolean(process.env['BRAVE_API_KEY']),
    braveMonthlyLimit: Number(process.env['BRAVE_MONTHLY_LIMIT'] || '950'),
    push: vapidStatus(process.env),
  })),
  version: appVersion(),
  canSignOut: readAccess(process.env).mode === 'google',
  preview: process.env['VERCEL_ENV'] !== 'production',
}));
