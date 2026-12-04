/**
 * Install-scoped random device id (02 §6, NFR-15). UUID v4 from expo-crypto (a CSPRNG — never
 * Math.random), kept in SecureStore, never in AsyncStorage, never logged.
 */
import * as Crypto from 'expo-crypto';

import { isUuidV4 } from '@/constants/validation';

import { secureGet, secureSet } from './secure-store';

export const DEVICE_ID_KEY = 'busnow.v1.deviceId';

let pending: Promise<string> | null = null;

async function loadOrCreate(): Promise<string> {
  const stored = await secureGet(DEVICE_ID_KEY);
  if (isUuidV4(stored)) return stored;
  const created = Crypto.randomUUID().toLowerCase();
  await secureSet(DEVICE_ID_KEY, created);
  return created;
}

export function getDeviceId(): Promise<string> {
  pending ??= loadOrCreate().catch((error: unknown) => {
    pending = null;
    throw error;
  });
  return pending;
}

/** Tests only: forget the memoized id. */
export function resetDeviceIdCache(): void {
  pending = null;
}
