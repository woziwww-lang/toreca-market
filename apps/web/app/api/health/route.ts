import { route } from '@/lib/server/http.ts';
import { appVersion } from '@/lib/server/version.ts';

export const dynamic = 'force-dynamic';

// 只说明程序活着、是哪一版，不碰数据库
export const GET = route(async () => ({ ok: true, version: appVersion() }), {
  sameOrigin: false,
});
