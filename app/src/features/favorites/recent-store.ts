/** Recently viewed routes (FR-03): max 10, newest first, no duplicates (02 §6). */
import type { RouteSummary } from '@/api/types';
import { MAX_RECENT } from '@/constants/config';
import { nowIso } from '@/lib/clock';
import { createPersistedStore, useStore } from '@/lib/persisted-store';
import { STORAGE_KEYS } from '@/lib/storage';

import { isIsoString, isRouteSummary } from './route-summary';

export type RecentItem = { route: RouteSummary; viewedAt: string };

export function addRecent(items: RecentItem[], route: RouteSummary, viewedAt: string): RecentItem[] {
  return [{ route, viewedAt }, ...items.filter((i) => i.route.id !== route.id)].slice(0, MAX_RECENT);
}

export function removeRecent(items: RecentItem[], routeId: string): RecentItem[] {
  return items.filter((i) => i.route.id !== routeId);
}

/** Corrupt storage → [], invalid items dropped, duplicates and overflow trimmed. */
export function parseRecent(raw: unknown): RecentItem[] {
  if (typeof raw !== 'object' || raw === null) return [];
  const { version, items } = raw as { version?: unknown; items?: unknown };
  if (version !== 1 || !Array.isArray(items)) return [];
  const seen = new Set<string>();
  const out: RecentItem[] = [];
  for (const item of items) {
    if (typeof item !== 'object' || item === null) continue;
    const { route, viewedAt } = item as Record<string, unknown>;
    if (!isRouteSummary(route) || !isIsoString(viewedAt) || seen.has(route.id)) continue;
    seen.add(route.id);
    out.push({ route, viewedAt });
    if (out.length === MAX_RECENT) break;
  }
  return out;
}

export const recentStore = createPersistedStore<RecentItem[]>(
  STORAGE_KEYS.recentRoutes,
  parseRecent,
  (items) => ({ version: 1, items }),
  [],
);

export const recentActions = {
  record: (route: RouteSummary) => recentStore.set((items) => addRecent(items, route, nowIso())),
  remove: (routeId: string) => recentStore.set((items) => removeRecent(items, routeId)),
  clear: () => recentStore.set(() => []),
};

export function useRecent(): RecentItem[] {
  return useStore(recentStore);
}
