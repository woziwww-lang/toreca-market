import { route } from '@/lib/server/http.ts';

export const dynamic = 'force-dynamic';

// 只说明程序活着、是哪一版，不碰数据库
export const GET = route(async () => ({ ok: true, version: process.env['VERCEL_GIT_COMMIT_SHA']?.slice(0, 7) ?? 'dev' }), {
  sameOrigin: false,
});
