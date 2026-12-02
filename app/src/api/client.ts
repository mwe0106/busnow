import { Platform } from 'react-native';

import type { ErrorBody } from './types';

/**
 * Server base URL. Set EXPO_PUBLIC_API_BASE_URL in .env (see .env.example).
 * Default: a server on the dev machine, as seen from the Android emulator (10.0.2.2).
 */
export const API_BASE_URL =
  process.env.EXPO_PUBLIC_API_BASE_URL ??
  (Platform.OS === 'android' ? 'http://10.0.2.2:8000' : 'http://localhost:8000');

/** Stable codes from the server, plus client-side ones. */
export type ApiErrorCode =
  | 'NOT_FOUND'
  | 'UPSTREAM_AUTH'
  | 'UPSTREAM_QUOTA'
  | 'UPSTREAM_UNAVAILABLE'
  | 'REPLAY_MISS'
  | 'NETWORK'
  | 'TIMEOUT'
  | 'UNKNOWN';

export class ApiError extends Error {
  constructor(
    readonly code: ApiErrorCode,
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

const TIMEOUT_MS = 10_000;

type Query = Record<string, string | number | undefined>;

export async function apiGet<T>(path: string, query: Query = {}, signal?: AbortSignal): Promise<T> {
  const params = Object.entries(query)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&');
  const url = `${API_BASE_URL}${path}${params ? `?${params}` : ''}`;

  // Abort on timeout, and also when the caller (TanStack Query, on unmount) aborts.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort('timeout'), TIMEOUT_MS);
  const onCallerAbort = () => controller.abort('caller');
  signal?.addEventListener('abort', onCallerAbort);

  let response: Response;
  try {
    response = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
  } catch (error) {
    if (controller.signal.aborted && controller.signal.reason === 'timeout') {
      throw new ApiError('TIMEOUT', `timeout after ${TIMEOUT_MS}ms: ${path}`);
    }
    if (controller.signal.aborted) throw error; // cancelled by the caller: let Query handle it
    throw new ApiError('NETWORK', `network error: ${path}`);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onCallerAbort);
  }

  if (response.ok) return (await response.json()) as T;

  let body: Partial<ErrorBody> = {};
  try {
    body = (await response.json()) as ErrorBody;
  } catch {
    // non-JSON error page, e.g. a hosting proxy while the server is waking up
  }
  const known: ApiErrorCode[] = [
    'NOT_FOUND',
    'UPSTREAM_AUTH',
    'UPSTREAM_QUOTA',
    'UPSTREAM_UNAVAILABLE',
    'REPLAY_MISS',
  ];
  const code = known.find((c) => c === body.code) ?? (response.status === 404 ? 'NOT_FOUND' : 'UNKNOWN');
  throw new ApiError(code, body.message ?? `HTTP ${response.status}`, response.status);
}
