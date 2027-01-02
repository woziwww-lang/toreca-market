import { finishLogin, readAccess } from '@/lib/server/auth.ts';

export const dynamic = 'force-dynamic';

export function GET(request: Request): Promise<Response> | Response {
  const access = readAccess(process.env);
  return access.mode === 'google' ? finishLogin(request, access.config) : new Response('login is not configured', { status: 503 });
}
