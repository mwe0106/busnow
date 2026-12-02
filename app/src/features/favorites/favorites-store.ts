/** Favorite routes (FR-04): max 20, newest first, snapshot kept for offline display (02 §6). */
import type { RouteSummary } from '@/api/types';
import { MAX_FAVORITES } from '@/constants/config';
import { nowIso } from '@/lib/clock';
import { createPersistedStore, useStore } from '@/lib/persisted-store';
import { STORAGE_KEYS } from '@/lib/storage';

import { isIsoString, isRouteSummary } from './route-summary';

export type FavoriteItem = { route: RouteSummary; addedAt: string; stale: boolean };

export type ToggleResult = 'added' | 'removed' | 'full';

export function toggleFavorite(
  items: FavoriteItem[],
  route: RouteSummary,
  addedAt: string,
): { items: FavoriteItem[]; result: ToggleResult } {
  if (items.some((i) => i.route.id === route.id)) {
    return { items: items.filter((i) => i.route.id !== route.id), result: 'removed' };
  }
  if (items.length >= MAX_FAVORITES) return { items, result: 'full' };
  return { items: [{ route, addedAt, stale: false }, ...items], result: 'added' };
}

/** Detail fetched → refresh the snapshot; 404 → mark stale ("no longer in service"). */
export function updateFavoriteSnapshot(items: FavoriteItem[], route: RouteSummary): FavoriteItem[] {
  if (!items.some((i) => i.route.id === route.id)) return items;
  return items.map((i) => (i.route.id === route.id ? { ...i, route, stale: false } : i));
}

export function markFavoriteStale(items: FavoriteItem[], routeId: string): FavoriteItem[] {
  if (!items.some((i) => i.route.id === routeId && !i.stale)) return items;
  return items.map((i) => (i.route.id === routeId ? { ...i, stale: true } : i));
}

export function parseFavorites(raw: unknown): FavoriteItem[] {
  if (typeof raw !== 'object' || raw === null) return [];
  const { version, items } = raw as { version?: unknown; items?: unknown };
  if (version !== 1 || !Array.isArray(items)) return [];
  const seen = new Set<string>();
  const out: FavoriteItem[] = [];
  for (const item of items) {
    if (typeof item !== 'object' || item === null) continue;
    const { route, addedAt, stale } = item as Record<string, unknown>;
    if (!isRouteSummary(route) || !isIsoString(addedAt) || seen.has(route.id)) continue;
    seen.add(route.id);
    out.push({ route, addedAt, stale: stale === true });
    if (out.length === MAX_FAVORITES) break;
  }
  return out;
}

export const favoritesStore = createPersistedStore<FavoriteItem[]>(
  STORAGE_KEYS.favorites,
  parseFavorites,
  (items) => ({ version: 1, items }),
  [],
);

export const favoriteActions = {
  toggle(route: RouteSummary): ToggleResult {
    let result: ToggleResult = 'removed';
    favoritesStore.set((items) => {
      const next = toggleFavorite(items, route, nowIso());
      result = next.result;
      return next.items;
    });
    return result;
  },
  updateSnapshot: (route: RouteSummary) => favoritesStore.set((items) => updateFavoriteSnapshot(items, route)),
  markStale: (routeId: string) => favoritesStore.set((items) => markFavoriteStale(items, routeId)),
};

export function useFavorites(): FavoriteItem[] {
  return useStore(favoritesStore);
}

export function useIsFavorite(routeId: string | null): boolean {
  return useFavorites().some((i) => i.route.id === routeId);
}
