/** Favorite stops (FR-38): max 20, newest first, separate key from favorite routes (02 §10-8, D9). */
import type { StopSummary } from '@/api/types';
import { MAX_FAVORITE_STOPS } from '@/constants/config';
import { nowIso } from '@/lib/clock';
import { createPersistedStore, useStore } from '@/lib/persisted-store';
import { STORAGE_KEYS } from '@/lib/storage';

import { isIsoString } from './route-summary';
import { sameStopSnapshot, snapshotOf, toStopSummary } from './stop-summary';
import type { ToggleResult } from './favorites-store';

export type FavoriteStopItem = { stop: StopSummary; addedAt: string; stale: boolean };

export function toggleFavoriteStop(
  items: FavoriteStopItem[],
  stop: StopSummary,
  addedAt: string,
): { items: FavoriteStopItem[]; result: ToggleResult } {
  if (items.some((i) => i.stop.id === stop.id)) {
    return { items: items.filter((i) => i.stop.id !== stop.id), result: 'removed' };
  }
  if (items.length >= MAX_FAVORITE_STOPS) return { items, result: 'full' };
  return { items: [{ stop: snapshotOf(stop), addedAt, stale: false }, ...items], result: 'added' };
}

/** Board fetched → refresh the snapshot and clear `stale`; unchanged → same array (no write). */
export function updateFavoriteStopSnapshot(items: FavoriteStopItem[], stop: StopSummary): FavoriteStopItem[] {
  const current = items.find((i) => i.stop.id === stop.id);
  if (!current || (!current.stale && sameStopSnapshot(current.stop, stop))) return items;
  return items.map((i) => (i.stop.id === stop.id ? { ...i, stop: snapshotOf(stop), stale: false } : i));
}

/** Board 404 → "this stop can no longer be found" (SC-09-7). */
export function markFavoriteStopStale(items: FavoriteStopItem[], stopId: string): FavoriteStopItem[] {
  if (!items.some((i) => i.stop.id === stopId && !i.stale)) return items;
  return items.map((i) => (i.stop.id === stopId ? { ...i, stale: true } : i));
}

export function parseFavoriteStops(raw: unknown): FavoriteStopItem[] {
  if (typeof raw !== 'object' || raw === null) return [];
  const { version, items } = raw as { version?: unknown; items?: unknown };
  if (version !== 1 || !Array.isArray(items)) return [];
  const seen = new Set<string>();
  const out: FavoriteStopItem[] = [];
  for (const item of items) {
    if (typeof item !== 'object' || item === null) continue;
    const { stop: rawStop, addedAt, stale } = item as Record<string, unknown>;
    const stop = toStopSummary(rawStop);
    if (!stop || !isIsoString(addedAt) || seen.has(stop.id)) continue;
    seen.add(stop.id);
    out.push({ stop, addedAt, stale: stale === true });
    if (out.length === MAX_FAVORITE_STOPS) break;
  }
  return out;
}

export const favoriteStopsStore = createPersistedStore<FavoriteStopItem[]>(
  STORAGE_KEYS.favoriteStops,
  parseFavoriteStops,
  (items) => ({ version: 1, items }),
  [],
);

export const favoriteStopActions = {
  toggle(stop: StopSummary): ToggleResult {
    let result: ToggleResult = 'removed';
    favoriteStopsStore.set((items) => {
      const next = toggleFavoriteStop(items, stop, nowIso());
      result = next.result;
      return next.items;
    });
    return result;
  },
  updateSnapshot: (stop: StopSummary) => favoriteStopsStore.set((items) => updateFavoriteStopSnapshot(items, stop)),
  markStale: (stopId: string) => favoriteStopsStore.set((items) => markFavoriteStopStale(items, stopId)),
};

export function useFavoriteStops(): FavoriteStopItem[] {
  return useStore(favoriteStopsStore);
}

export function useIsFavoriteStop(stopId: string | null): boolean {
  return useFavoriteStops().some((i) => i.stop.id === stopId);
}
