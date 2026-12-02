import { Platform } from 'react-native';

import { REQUEST_TIMEOUT_MS } from '@/constants/config';
import { isAllowedBaseUrl } from '@/lib/http-guard';

import type { ErrorBody } from './types';

/**
 * Server base URL. Set EXPO_PUBLIC_API_BASE_URL in .env (see .env.example).
 * Default: a server on the dev machine, as seen from the Android emulator (10.0.2.2).
 * Release builds must use https:// for public hosts (lib/http-guard.ts).
 */
export const API_BASE_URL = (
  process.env.EXPO_PUBLIC_API_BASE_URL ??
  (Platform.OS === 'android' ? 'http://10.0.2.2:8000' : 'http://localhost:8000')
).replace(/\/+$/, '');

/** Codes the server sends (02 §4-9). */
export const SERVER_ERROR_CODES = [
  'NOT_FOUND',
  'VALIDATION_ERROR',
  'PAYLOAD_TOO_LARGE',
  'METHOD_NOT_ALLOWED',
  'ALERT_TOO_SOON',
  'ALERT_NOT_IN_SERVICE',
  'ALERT_LIMIT',
  'ALERT_DUPLICATE',
  'ALERT_CAPACITY',
  'UPSTREAM_AUTH',
  'UPSTREAM_UNAVAILABLE',
  'UPSTREAM_QUOTA',
  'REPLAY_MISS',
  'INTERNAL',
] as const;

/** Codes made by the app itself. */
export const CLIENT_ERROR_CODES = ['NETWORK', 'TIMEOUT', 'CONFIG', 'UNKNOWN'] as const;

export type ApiErrorCode = (typeof SERVER_ERROR_CODES)[number] | (typeof CLIENT_ERROR_CODES)[number];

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

export function errorCodeOf(error: unknown): ApiErrorCode {
  return error instanceof ApiError ? error.code : 'UNKNOWN';
}

type Query = Record<string, string | number | undefined>;
type Method = 'GET' | 'POST' | 'DELETE';

function buildUrl(path: string, query: Query): string {
  const params = Object.entries(query)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&');
  return `${API_BASE_URL}${path}${params ? `?${params}` : ''}`;
}

/** Overridable in tests; true in development builds. */
export const runtime = { isDev: typeof __DEV__ === 'undefined' ? true : __DEV__ };

/**
 * One request with a 10 s timeout. Server errors become ApiError(code). A caller abort (TanStack
 * Query cancelling on unmount) is re-thrown as-is so Query ignores it (NFR-02).
 */
export async function apiRequest<T>(
  method: Method,
  path: string,
  options: { query?: Query; body?: unknown; signal?: AbortSignal } = {},
): Promise<T> {
  if (!isAllowedBaseUrl(API_BASE_URL, runtime.isDev)) {
    throw new ApiError('CONFIG', 'insecure or invalid API base URL');
  }
  const url = buildUrl(path, options.query ?? {});
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort('timeout'), REQUEST_TIMEOUT_MS);
  const signal = options.signal;
  const onCallerAbort = () => controller.abort('caller');
  if (signal?.aborted) controller.abort('caller');
  signal?.addEventListener('abort', onCallerAbort);

  const headers: Record<string, string> = { Accept: 'application/json' };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';

  let response: Response;
  try {
    response = await fetch(url, {
      method,
      signal: controller.signal,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch (error) {
    if (controller.signal.aborted && controller.signal.reason === 'timeout') {
      throw new ApiError('TIMEOUT', `timeout after ${REQUEST_TIMEOUT_MS}ms: ${path}`);
    }
    if (controller.signal.aborted) throw error; // cancelled by the caller: let Query handle it
    throw new ApiError('NETWORK', `network error: ${path}`);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onCallerAbort);
  }

  if (response.ok) {
    if (response.status === 204) return undefined as T;
    return (await response.json()) as T;
  }

  let body: Partial<ErrorBody> = {};
  try {
    body = (await response.json()) as ErrorBody;
  } catch {
    // non-JSON error page, e.g. a hosting proxy while the server is waking up
  }
  const known = SERVER_ERROR_CODES.find((c) => c === body?.code);
  const code: ApiErrorCode = known ?? (response.status === 404 ? 'NOT_FOUND' : 'UNKNOWN');
  // The server message is for developers only and is never shown (D4, SEC-24).
  throw new ApiError(code, `HTTP ${response.status} ${code}`, response.status);
}

export function apiGet<T>(path: string, query: Query = {}, signal?: AbortSignal): Promise<T> {
  return apiRequest<T>('GET', path, { query, signal });
}

export function apiPost<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  return apiRequest<T>('POST', path, { body, signal });
}

export function apiDelete(path: string, query: Query = {}, signal?: AbortSignal): Promise<void> {
  return apiRequest<void>('DELETE', path, { query, signal });
}
