/** Test-controlled screen environment (online, focused+foreground) read by the mocked hooks. */
import { useSyncExternalStore } from 'react';

/** `appActive` feeds a mocked `useAppActive` in tests that need foreground/background (FL-03). */
type Env = { online: boolean; screenActive: boolean; appActive: boolean };

const env: Env = { online: true, screenActive: true, appActive: true };
const listeners = new Set<() => void>();

export function setEnv(patch: Partial<Env>): void {
  Object.assign(env, patch);
  listeners.forEach((l) => l());
}

export function resetEnv(): void {
  setEnv({ online: true, screenActive: true, appActive: true });
}

export function useEnv<K extends keyof Env>(key: K): Env[K] {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => env[key],
  );
}
