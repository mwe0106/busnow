import AsyncStorage from '@react-native-async-storage/async-storage';

import { alertsStore, parseLocalAlerts } from '@/features/alerts/alerts-store';
import { parseFavorites } from '@/features/favorites/favorites-store';
import { parseRecent, recentStore } from '@/features/favorites/recent-store';
import { languageStore, parseLanguageSetting } from '@/i18n/language-store';
import { STORAGE_KEYS } from '@/lib/storage';
import { alert, route472 } from '@/test-utils/fixtures';

const corrupt: unknown[] = ['{', null, 42, 'text', [], { version: 2, items: [] }, { version: 1, items: 'x' }];

describe('local storage parsing never crashes [SEC-20]', () => {
  it.each(corrupt)('corrupt value %p → defaults', (raw) => {
    expect(parseFavorites(raw)).toEqual([]);
    expect(parseRecent(raw)).toEqual([]);
    expect(parseLocalAlerts(raw)).toEqual([]);
    expect(parseLanguageSetting(raw)).toBe('system');
  });

  it('drops invalid items, duplicates and overflow', () => {
    const good = { route: route472, addedAt: '2026-12-03T00:00:00.000Z', stale: false };
    const many = Array.from({ length: 25 }, (_, i) => ({ ...good, route: { ...route472, id: String(990000100 + i) } }));
    expect(parseFavorites({ version: 1, items: many })).toHaveLength(20);
    expect(
      parseFavorites({
        version: 1,
        items: [good, good, { route: { ...route472, id: 'abc' }, addedAt: good.addedAt }, { route: route472 }, 7],
      }),
    ).toHaveLength(1);
    expect(
      parseLocalAlerts({
        version: 1,
        items: [
          { alert: alert(), notificationId: null, scheduledFor: null, notified: false, syncedAt: '2026-12-03T00:00:00Z' },
          { alert: { ...alert(), status: 'weird' }, notificationId: null, scheduledFor: null, notified: false, syncedAt: 'x' },
        ],
      }),
    ).toHaveLength(1);
  });

  it('reads corrupt JSON from AsyncStorage as defaults', async () => {
    await AsyncStorage.setItem(STORAGE_KEYS.recentRoutes, '{not json');
    recentStore.reset();
    await expect(recentStore.hydrate()).resolves.toEqual([]);
  });

  it('writes only the four documented keys, never the device id or realtime data', async () => {
    const setItem = jest.spyOn(AsyncStorage, 'setItem');
    recentStore.set(() => [{ route: route472, viewedAt: '2026-12-03T00:00:00.000Z' }]);
    languageStore.set(() => 'ja');
    alertsStore.set(() => []);
    await Promise.resolve();
    const keys = setItem.mock.calls.map(([k]) => k);
    expect(new Set(keys)).toEqual(new Set([STORAGE_KEYS.recentRoutes, STORAGE_KEYS.language, STORAGE_KEYS.alerts]));
    for (const k of keys) expect(Object.values(STORAGE_KEYS)).toContain(k);
  });
});
