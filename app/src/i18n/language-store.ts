import { createPersistedStore, useStore } from '@/lib/persisted-store';
import { STORAGE_KEYS } from '@/lib/storage';

import { LANGUAGE_SETTINGS, type LanguageSetting } from './resources';

export function parseLanguageSetting(raw: unknown): LanguageSetting {
  if (typeof raw === 'object' && raw !== null) {
    const { version, value } = raw as { version?: unknown; value?: unknown };
    if (version === 1 && LANGUAGE_SETTINGS.includes(value as LanguageSetting)) return value as LanguageSetting;
  }
  return 'system';
}

export const languageStore = createPersistedStore<LanguageSetting>(
  STORAGE_KEYS.language,
  parseLanguageSetting,
  (value) => ({ version: 1, value }),
  'system',
);

export function useLanguageSetting(): LanguageSetting {
  return useStore(languageStore);
}
