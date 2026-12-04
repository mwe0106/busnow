import { type QueryClient, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { useStopBoardQuery } from '@/api/queries';
import { queryKeys } from '@/api/query-keys';
import type { StopBoard, StopSummary } from '@/api/types';
import { isArsId } from '@/constants/validation';
import { useRealtimeActive } from '@/lib/use-realtime-active';
import { type FavoriteStopItem, useFavoriteStops } from '@/features/favorites/favorite-stops-store';
import { type RecentStopItem, useRecentStops } from '@/features/favorites/recent-stops-store';

/**
 * A stop snapshot the app already knows (05 §16-3): favorites → recent → stop search results in the
 * query cache. Shown before the first board response and used for the `ars_id` hint.
 */
export function findStopSnapshot(
  stopId: string,
  favorites: FavoriteStopItem[],
  recent: RecentStopItem[],
  client: QueryClient,
): StopSummary | null {
  const fav = favorites.find((i) => i.stop.id === stopId);
  if (fav) return fav.stop;
  const rec = recent.find((i) => i.stop.id === stopId);
  if (rec) return rec.stop;
  for (const [, data] of client.getQueriesData<StopSummary[]>({ queryKey: ['stops', 'search'] })) {
    const hit = data?.find((s) => s.id === stopId);
    if (hit) return hit;
  }
  return null;
}

/**
 * S08 data: one board request per 15 s while the screen is focused, foregrounded and online (FR-33,
 * NFR-19). The `ars_id` hint is the 5-digit number from the latest response, a known snapshot or
 * the deep link, whichever exists (02 §10-7-3, G18).
 */
export function useStopBoard(stopId: string | null, linkHint: string | null) {
  const { active, online } = useRealtimeActive();
  const client = useQueryClient();
  const favorites = useFavoriteStops();
  const recent = useRecentStops();
  const cached = stopId ? client.getQueryData<StopBoard>(queryKeys.stopBoard(stopId)) : undefined;
  const snapshot = useMemo(
    () => (stopId ? findStopSnapshot(stopId, favorites, recent, client) : null),
    [stopId, favorites, recent, client],
  );
  const hint = [cached?.stop.ars_id, snapshot?.ars_id, linkHint].find(isArsId) ?? null;
  const query = useStopBoardQuery(stopId, hint, active);
  return { ...query, online, active, snapshot };
}
