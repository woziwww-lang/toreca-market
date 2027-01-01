'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from './api.ts';

export type ApiState<T> =
  | { status: 'loading' }
  | { status: 'ok'; data: T }
  | { status: 'error'; error: ApiError };

// path 为 null 时不请求
export function useApi<T>(path: string | null): ApiState<T> & { reload: () => void } {
  const [state, setState] = useState<ApiState<T>>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (path === null) return;
    const abort = new AbortController();
    setState({ status: 'loading' });
    api<T>(path, { signal: abort.signal }).then(
      (data) => setState({ status: 'ok', data }),
      (e: unknown) => {
        if (abort.signal.aborted) return;
        setState({ status: 'error', error: e instanceof ApiError ? e : new ApiError('internal') });
      },
    );
    return () => abort.abort();
  }, [path, attempt]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  return { ...state, reload };
}
