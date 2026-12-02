/** expo-secure-store wrapper (06 F4). Only lib/device-id.ts uses it. */
import * as SecureStore from 'expo-secure-store';

export async function secureGet(key: string): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(key);
  } catch {
    return null;
  }
}

export async function secureSet(key: string, value: string): Promise<void> {
  try {
    await SecureStore.setItemAsync(key, value);
  } catch {
    // Not persisted: a new id is generated next launch (alerts then look expired). Acceptable.
  }
}
