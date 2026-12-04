import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  favoritesStore,
  markFavoriteStale,
  parseFavorites,
  toggleFavorite,
  updateFavoriteSnapshot,
} from '@/features/favorites/favorites-store';
import { STORAGE_KEYS } from '@/lib/storage';
import { route472 } from '@/test-utils/fixtures';

const at = '2026-12-03T00:00:00.000Z';

describe('favorites (FR-04)', () => {
  it('toggles on and off, max 20', () => {
    const on = toggleFavorite([], route472, at);
    expect(on.result).toBe('added');
    expect(toggleFavorite(on.items, route472, at)).toEqual({ items: [], result: 'removed' });
    const full = Array.from({ length: 20 }, (_, i) => ({ route: { ...route472, id: String(i + 1) }, addedAt: at, stale: false }));
    expect(toggleFavorite(full, route472, at).result).toBe('full');
  });

  it('marks a removed route stale and clears it on a fresh snapshot (EX-08)', () => {
    const items = toggleFavorite([], route472, at).items;
    const stale = markFavoriteStale(items, route472.id);
    expect(stale[0].stale).toBe(true);
    expect(updateFavoriteSnapshot(stale, { ...route472, interval_min: 7 })[0]).toMatchObject({ stale: false, route: { interval_min: 7 } });
  });

  it('persists and restores across restarts, without the network [AC-05-2]', async () => {
    favoritesStore.reset();
    favoritesStore.set((items) => toggleFavorite(items, route472, at).items);
    await Promise.resolve();
    const raw = JSON.parse((await AsyncStorage.getItem(STORAGE_KEYS.favorites)) as string);
    favoritesStore.reset();
    expect(parseFavorites(raw)).toHaveLength(1);
    await expect(favoritesStore.hydrate()).resolves.toEqual([expect.objectContaining({ route: route472 })]);
  });
});
