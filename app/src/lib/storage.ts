/**
 * AsyncStorage wrapper (06 F4). The only module that imports AsyncStorage. Every read is defensive:
 * a missing, unreadable or corrupt value yields null and never throws (02 §6).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

export const STORAGE_KEYS = {
  favorites: 'busnow.v1.favorites',
  recentRoutes: 'busnow.v1.recentRoutes',
  language: 'busnow.v1.language',
  alerts: 'busnow.v1.alerts',
  favoriteStops: 'busnow.v1.favoriteStops',
  recentStops: 'busnow.v1.recentStops',
  searchTab: 'busnow.v1.searchTab',
} as const;

export type StorageKey = (typeof STORAGE_KEYS)[keyof typeof STORAGE_KEYS];

export async function readJson(key: StorageKey): Promise<unknown> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw == null ? null : (JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}

export async function writeJson(key: StorageKey, value: unknown): Promise<void> {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or unavailable: keep the in-memory state, nothing else to do.
  }
}

export async function removeKey(key: StorageKey): Promise<void> {
  try {
    await AsyncStorage.removeItem(key);
  } catch {
    // ignore
  }
}
