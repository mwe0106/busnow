import { type QueryClient, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

import { healthQueryOptions } from '@/api/queries';
import { WARMUP_AFTER_BACKGROUND_MS, WARMUP_RECENT_MS } from '@/constants/config';
import { now } from '@/lib/clock';
import { useAppActive } from '@/lib/use-app-active';
import { useOnlineStatus } from '@/lib/use-online-status';

/**
 * Sends one `GET /health` so a scaled-to-zero server starts booting while the user is still typing
 * (FL-03, 05 §17-2). Skipped when offline, when /health is already in flight, or when it succeeded
 * within the last minute. Uses the `['health']` query, so the demo badge shares the same request.
 * Failures are swallowed by `prefetchQuery`: nothing is shown to the user. Returns whether it sent.
 */
export function warmUpServer(client: QueryClient, online: boolean): boolean {
  if (!online) return false;
  const options = healthQueryOptions();
  const state = client.getQueryState(options.queryKey);
  if (state?.fetchStatus === 'fetching') return false;
  if (state?.status === 'success' && now() - state.dataUpdatedAt < WARMUP_RECENT_MS) return false;
  void client.prefetchQuery({ ...options, staleTime: 0 });
  return true;
}

/**
 * Root-level warm-up (independent of any screen): once at app start, and once when the app comes
 * back to the foreground after ≥ 10 minutes in the background.
 */
export function useServerWarmup(): void {
  const client = useQueryClient();
  const online = useOnlineStatus();
  const appActive = useAppActive();
  const onlineRef = useRef(online);
  const backgroundSince = useRef<number | null>(null);

  useEffect(() => {
    onlineRef.current = online;
  }, [online]);

  useEffect(() => {
    warmUpServer(client, onlineRef.current);
  }, [client]);

  useEffect(() => {
    if (!appActive) {
      if (backgroundSince.current === null) backgroundSince.current = now();
      return;
    }
    const since = backgroundSince.current;
    backgroundSince.current = null;
    if (since !== null && now() - since >= WARMUP_AFTER_BACKGROUND_MS) warmUpServer(client, onlineRef.current);
  }, [appActive, client]);
}
