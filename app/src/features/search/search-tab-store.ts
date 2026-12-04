/** Last used search tab (FR-27): `routes` on first run, restored on the next launch (02 §10-8). */
import { createPersistedStore, useStore } from '@/lib/persisted-store';
import { STORAGE_KEYS } from '@/lib/storage';

export type SearchTab = 'routes' | 'stops';

export function parseSearchTab(raw: unknown): SearchTab {
  if (typeof raw !== 'object' || raw === null) return 'routes';
  const { version, value } = raw as { version?: unknown; value?: unknown };
  return version === 1 && value === 'stops' ? 'stops' : 'routes';
}

export const searchTabStore = createPersistedStore<SearchTab>(
  STORAGE_KEYS.searchTab,
  parseSearchTab,
  (value) => ({ version: 1, value }),
  'routes',
);

export const setSearchTab = (tab: SearchTab) => searchTabStore.set(() => tab);

export function useSearchTab(): SearchTab {
  return useStore(searchTabStore);
}
