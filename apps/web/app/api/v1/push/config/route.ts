import { readVapid, ServiceError } from '@toreca/search';
import { route } from '@/lib/server/http.ts';

export const dynamic = 'force-dynamic';

// 公钥本来就是给浏览器用的
export const GET = route(async () => {
  const vapid = readVapid(process.env);
  if (!vapid) throw new ServiceError('not_configured', 'VAPID keys are not set');
  return { publicKey: vapid.publicKey };
});
