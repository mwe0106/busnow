/**
 * Tiny in-memory store mirrored to AsyncStorage. Memory is updated first (UI is instant), then the
 * value is written in the background. `hydrate()` runs once at startup; a corrupt value falls back to
 * the initial value (02 §6).
 */
import { useSyncExternalStore } from 'react';

import { readJson, type StorageKey, writeJson } from './storage';

export type PersistedStore<T> = {
  get(): T;
  set(updater: (prev: T) => T): T;
  subscribe(listener: () => void): () => void;
  hydrate(): Promise<T>;
  isHydrated(): boolean;
  /** Tests only. */
  reset(value?: T): void;
};

export function createPersistedStore<T>(
  key: StorageKey,
  parse: (raw: unknown) => T,
  serialize: (value: T) => unknown,
  initial: T,
): PersistedStore<T> {
  let value = initial;
  let hydrated = false;
  let hydrating: Promise<T> | null = null;
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((l) => l());

  return {
    get: () => value,
    set(updater) {
      const next = updater(value);
      if (next !== value) {
        value = next;
        emit();
        void writeJson(key, serialize(next));
      }
      return next;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    hydrate() {
      hydrating ??= readJson(key).then((raw) => {
        let parsed: T;
        try {
          parsed = raw == null ? initial : parse(raw);
        } catch {
          parsed = initial;
        }
        // Changes made before hydration finished win over the stored value.
        if (!hydrated && value === initial) value = parsed;
        hydrated = true;
        emit();
        return value;
      });
      return hydrating;
    },
    isHydrated: () => hydrated,
    reset(next = initial) {
      value = next;
      hydrated = false;
      hydrating = null;
      emit();
    },
  };
}

export function useStore<T>(store: PersistedStore<T>): T {
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}
