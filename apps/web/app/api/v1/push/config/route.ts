import { readVapid } from '@toreca/search';
import { route } from '@/lib/server/http.ts';

export const dynamic = 'force-dynamic';

// 公钥本来就是给浏览器用的
export const GET = route(async () => ({ publicKey: readVapid(process.env).publicKey }));
