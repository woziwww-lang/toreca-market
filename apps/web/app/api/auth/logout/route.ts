import { ServiceError } from '@toreca/search';
import { endSession } from '@/lib/server/auth.ts';
import { isSameOrigin, problem } from '@/lib/server/http.ts';

export const dynamic = 'force-dynamic';

export function POST(request: Request): Response {
  if (!isSameOrigin(request)) return problem(new ServiceError('forbidden', 'cross-site request'), request);
  return endSession();
}
