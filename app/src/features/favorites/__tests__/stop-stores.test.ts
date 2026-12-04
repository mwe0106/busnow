import AsyncStorage from '@react-native-async-storage/async-storage';

import type { StopSummary } from '@/api/types';
import {
  favoriteStopActions,
  favoriteStopsStore,
  markFavoriteStopStale,
  parseFavoriteStops,
  toggleFavoriteStop,
  updateFavoriteStopSnapshot,
} from '@/features/favorites/favorite-stops-store';
import { favoritesStore } from '@/features/favorites/favorites-store';
import { addRecentStop, parseRecentStops, recentStopsStore, removeRecentStop } from '@/features/favorites/recent-stops-store';
import { toStopSummary } from '@/features/favorites/stop-summary';
import { parseSearchTab, searchTabStore, setSearchTab } from '@/features/search/search-tab-store';
import { STORAGE_KEYS } from '@/lib/storage';
import { route472 } from '@/test-utils/fixtures';
import { gangnamStops, stop90001 } from '@/test-utils/stop-fixtures';

const T = '2026-12-03T08:10:00.000Z';
const stopN = (n: number): StopSummary => ({ ...stop90001, id: String(991000100 + n), ars_id: String(90100 + n), name: `정류장${n}` });

beforeEach(async () => {
  await AsyncStorage.clear();
  favoriteStopsStore.reset();
  recentStopsStore.reset();
  searchTabStore.reset();
  favoritesStore.reset();
});

describe('favorite stops (FR-38, 02 §10-8)', () => {
  it('toggle adds newest first, removes on second tap [AC-09-1]', () => {
    let r = toggleFavoriteStop([], gangnamStops[0], T);
    expect(r.result).toBe('added');
    r = toggleFavoriteStop(r.items, stop90001, T);
    expect(r.items.map((i) => i.stop.id)).toEqual([stop90001.id, gangnamStops[0].id]);
    expect(r.items[0].stop.position).toBeNull(); // position is not stored
    r = toggleFavoriteStop(r.items, gangnamStops[0], T);
    expect(r.result).toBe('removed');
    expect(r.items.map((i) => i.stop.id)).toEqual([stop90001.id]);
  });

  it('20 is the limit: the 21st is refused [AC-09-4]', () => {
    let items = Array.from({ length: 20 }, (_, i) => ({ stop: stopN(i), addedAt: T, stale: false }));
    const r = toggleFavoriteStop(items, stopN(99), T);
    expect(r.result).toBe('full');
    expect(r.items).toHaveLength(20);
    items = r.items;
    expect(items.some((i) => i.stop.id === stopN(99).id)).toBe(false);
  });

  it('board success refreshes the snapshot and clears stale; 404 marks stale [AC-09-8]', () => {
    const items = toggleFavoriteStop([], { ...stop90001, direction: null, routes: null, route_count: null }, T).items;
    const stale = markFavoriteStopStale(items, stop90001.id);
    expect(stale[0].stale).toBe(true);
    expect(markFavoriteStopStale(stale, stop90001.id)).toBe(stale); // no change → same array (no write)
    const fresh = updateFavoriteStopSnapshot(stale, stop90001);
    expect(fresh[0]).toMatchObject({ stale: false, stop: { direction: '남대문로교회', route_count: 4 } });
    expect(updateFavoriteStopSnapshot(fresh, stop90001)).toBe(fresh);
  });

  it('actions persist under their own key', async () => {
    expect(favoriteStopActions.toggle(stop90001)).toBe('added');
    await new Promise((r) => setTimeout(r, 0));
    const raw = JSON.parse((await AsyncStorage.getItem(STORAGE_KEYS.favoriteStops)) ?? 'null');
    expect(raw).toMatchObject({ version: 1, items: [{ stop: { id: stop90001.id }, stale: false }] });
    expect(await AsyncStorage.getItem(STORAGE_KEYS.favorites)).toBeNull();
  });
});

describe('recent stops (FR-39)', () => {
  it('newest first, max 10: the oldest drops out [AC-09-5]', () => {
    let items = Array.from({ length: 10 }, (_, i) => ({ stop: stopN(i), viewedAt: T }));
    items = addRecentStop(items, stopN(50), T);
    expect(items).toHaveLength(10);
    expect(items[0].stop.id).toBe(stopN(50).id);
    expect(items.some((i) => i.stop.id === stopN(9).id)).toBe(false);
  });

  it('a stop seen again moves to the top without a duplicate [AC-09-6]', () => {
    let items = addRecentStop([], stopN(1), T);
    items = addRecentStop(items, stopN(2), T);
    items = addRecentStop(items, stopN(1), T);
    expect(items.map((i) => i.stop.id)).toEqual([stopN(1).id, stopN(2).id]);
  });

  it('delete one [AC-09-7]', () => {
    const items = addRecentStop(addRecentStop([], stopN(1), T), stopN(2), T);
    expect(removeRecentStop(items, stopN(2).id).map((i) => i.stop.id)).toEqual([stopN(1).id]);
  });
});

describe('stored data validation (NFR-26)', () => {
  it('corrupt or wrong-version values start empty [AC-09-10]', () => {
    for (const raw of [null, 'x', 42, [], { version: 2, items: [] }, { version: 1, items: 'no' }]) {
      expect(parseFavoriteStops(raw)).toEqual([]);
      expect(parseRecentStops(raw)).toEqual([]);
    }
  });

  it('drops only invalid items, normalizes unknown route types, de-duplicates, trims to max [AC-09-10]', () => {
    const good = { stop: stop90001, addedAt: T, stale: false };
    const items = [
      good,
      { stop: { ...stop90001 }, addedAt: T, stale: false }, // duplicate id
      { stop: { ...stop90001, id: 'abc' }, addedAt: T },
      { stop: { ...stop90001, id: '1', ars_id: '123' }, addedAt: T },
      { stop: { ...stop90001, id: '2', name: '' }, addedAt: T },
      { stop: { ...stop90001, id: '3', routes: [1, 2, 3, 4, 5, 6] }, addedAt: T },
      { stop: { ...stop90001, id: '4', route_count: -1 }, addedAt: T },
      { stop: { ...stop90001, id: '5' }, addedAt: 'not a date' },
      { stop: { ...stop90001, id: '6', routes: [{ id: '990000001', name: '472', type: 'hover' }] }, addedAt: T, stale: 'yes' },
    ];
    const parsed = parseFavoriteStops({ version: 1, items });
    expect(parsed.map((i) => i.stop.id)).toEqual([stop90001.id, '6']);
    expect(parsed[1].stop.routes?.[0].type).toBe('other');
    expect(parsed[1].stale).toBe(false);
    const many = Array.from({ length: 25 }, (_, i) => ({ stop: stopN(i), viewedAt: T }));
    expect(parseRecentStops({ version: 1, items: many })).toHaveLength(10);
    expect(toStopSummary({ ...gangnamStops[3] })).toMatchObject({ ars_id: null, routes: null, route_count: null });
  });

  it('a corrupt stop key does not touch route favorites (independent keys) [AC-09-10]', async () => {
    await AsyncStorage.setItem(STORAGE_KEYS.favoriteStops, '{not json');
    await AsyncStorage.setItem(
      STORAGE_KEYS.favorites,
      JSON.stringify({ version: 1, items: [{ route: route472, addedAt: T, stale: false }] }),
    );
    expect(await favoriteStopsStore.hydrate()).toEqual([]);
    expect((await favoritesStore.hydrate()).map((i) => i.route.id)).toEqual([route472.id]);
  });
});

describe('search tab memory (FR-27)', () => {
  it('first run is routes; unknown values fall back to routes', () => {
    expect(parseSearchTab(null)).toBe('routes');
    expect(parseSearchTab({ version: 1, value: 'stops' })).toBe('stops');
    expect(parseSearchTab({ version: 1, value: 'map' })).toBe('routes');
    expect(parseSearchTab({ version: 2, value: 'stops' })).toBe('routes');
  });

  it('is saved when changed and restored [AC-09-2]', async () => {
    setSearchTab('stops');
    await new Promise((r) => setTimeout(r, 0));
    expect(JSON.parse((await AsyncStorage.getItem(STORAGE_KEYS.searchTab)) ?? 'null')).toEqual({ version: 1, value: 'stops' });
    searchTabStore.reset();
    expect(await searchTabStore.hydrate()).toBe('stops');
  });
});
