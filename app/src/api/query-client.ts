import { QueryClient } from '@tanstack/react-query';

import { TIMEOUT_RETRY_LIMIT, TRANSIENT_RETRY_LIMIT } from '@/constants/config';

import { ApiError } from './client';

const TRANSIENT = new Set(['NETWORK', 'UPSTREAM_UNAVAILABLE', 'INTERNAL']);

/**
 * Retry transient failures only (FR-20, NFR-06). QUOTA, NOT_FOUND, validation and alert refusals will
 * not fix themselves. TIMEOUT means the server is probably waking up, so it gets ~60 s (FR-19).
 */
export function shouldRetry(failureCount: number, error: unknown): boolean {
  if (!(error instanceof ApiError)) return false;
  if (error.code === 'TIMEOUT') return failureCount < TIMEOUT_RETRY_LIMIT;
  return TRANSIENT.has(error.code) && failureCount < TRANSIENT_RETRY_LIMIT;
}

/** Exponential backoff 1 s, 2 s, … ; none after a timeout (the timeout already waited 10 s). */
export function retryDelay(failureCount: number, error: unknown): number {
  if (error instanceof ApiError && error.code === 'TIMEOUT') return 0;
  return Math.min(1000 * 2 ** failureCount, 8000);
}

export function makeQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: shouldRetry, retryDelay, refetchOnWindowFocus: false },
      mutations: { retry: false },
    },
  });
}
