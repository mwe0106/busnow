/** Recently viewed stops (FR-39): max 10, newest first, no duplicates (02 §10-8). */
import type { StopSummary } from '@/api/types';
import { MAX_RECENT_STOPS } from '@/constants/config';
import { nowIso } from '@/lib/clock';
import { createPersistedStore, useStore } from '@/lib/persisted-store';
import { STORAGE_KEYS } from '@/lib/storage';

import { isIsoString } from './route-summary';
import { snapshotOf, toStopSummary } from './stop-summary';

export type RecentStopItem = { stop: StopSummary; viewedAt: string };

export function addRecentStop(items: RecentStopItem[], stop: StopSummary, viewedAt: string): RecentStopItem[] {
  return [{ stop: snapshotOf(stop), viewedAt }, ...items.filter((i) => i.stop.id !== stop.id)].slice(0, MAX_RECENT_STOPS);
}

export function removeRecentStop(items: RecentStopItem[], stopId: string): RecentStopItem[] {
  return items.filter((i) => i.stop.id !== stopId);
}

export function parseRecentStops(raw: unknown): RecentStopItem[] {
  if (typeof raw !== 'object' || raw === null) return [];
  const { version, items } = raw as { version?: unknown; items?: unknown };
  if (version !== 1 || !Array.isArray(items)) return [];
  const seen = new Set<string>();
  const out: RecentStopItem[] = [];
  for (const item of items) {
    if (typeof item !== 'object' || item === null) continue;
    const { stop: rawStop, viewedAt } = item as Record<string, unknown>;
    const stop = toStopSummary(rawStop);
    if (!stop || !isIsoString(viewedAt) || seen.has(stop.id)) continue;
    seen.add(stop.id);
    out.push({ stop, viewedAt });
    if (out.length === MAX_RECENT_STOPS) break;
  }
  return out;
}

export const recentStopsStore = createPersistedStore<RecentStopItem[]>(
  STORAGE_KEYS.recentStops,
  parseRecentStops,
  (items) => ({ version: 1, items }),
  [],
);

export const recentStopActions = {
  record: (stop: StopSummary) => recentStopsStore.set((items) => addRecentStop(items, stop, nowIso())),
  remove: (stopId: string) => recentStopsStore.set((items) => removeRecentStop(items, stopId)),
  clear: () => recentStopsStore.set(() => []),
};

export function useRecentStops(): RecentStopItem[] {
  return useStore(recentStopsStore);
}
