/** Test-controlled screen environment (online, focused+foreground) read by the mocked hooks. */
import { useSyncExternalStore } from 'react';

type Env = { online: boolean; screenActive: boolean };

const env: Env = { online: true, screenActive: true };
const listeners = new Set<() => void>();

export function setEnv(patch: Partial<Env>): void {
  Object.assign(env, patch);
  listeners.forEach((l) => l());
}

export function resetEnv(): void {
  setEnv({ online: true, screenActive: true });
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
