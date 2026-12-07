import { useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { useStopBoardQuery } from '@/api/queries';
import { queryKeys } from '@/api/query-keys';
import type { StopBoard } from '@/api/types';
import { isArsId } from '@/constants/validation';
import { useRealtimeActive } from '@/lib/use-realtime-active';
import { useFavoriteStops } from '@/features/favorites/favorite-stops-store';
import { useRecentStops } from '@/features/favorites/recent-stops-store';
import { findStopSnapshot } from '@/features/snapshots/stop-snapshot';

// Moved to features/snapshots (shared with S02/S03, 05 §17-4); re-exported for existing imports.
export { findStopSnapshot };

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
