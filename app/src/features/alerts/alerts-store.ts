/** Device-side list of arrival alerts (02 §6 LocalAlert). */
import type { Alert, AlertStatus } from '@/api/types';
import { MAX_LOCAL_ALERTS, TRIGGERED_RETENTION_MS } from '@/constants/config';
import { isNumericId, isUuidV4 } from '@/constants/validation';
import { createPersistedStore, useStore } from '@/lib/persisted-store';
import { STORAGE_KEYS } from '@/lib/storage';

export type LocalAlert = {
  alert: Alert; // server response as-is (snake_case)
  notificationId: string | null; // expo-notifications scheduled id
  scheduledFor: string | null; // ISO
  notified: boolean; // a local notification for this alert.id was shown already (dedupe)
  syncedAt: string; // ISO
};

const STATUSES: AlertStatus[] = ['active', 'triggered', 'expired', 'cancelled'];
const isStr = (v: unknown): v is string => typeof v === 'string';
const isIso = (v: unknown): v is string => isStr(v) && !Number.isNaN(Date.parse(v));
const optIso = (v: unknown) => v === null || isIso(v);

export function isAlert(value: unknown): value is Alert {
  if (typeof value !== 'object' || value === null) return false;
  const a = value as Record<string, unknown>;
  return (
    isUuidV4(a.id) &&
    isNumericId(a.route_id) &&
    isStr(a.route_name) &&
    isNumericId(a.stop_id) &&
    typeof a.stop_seq === 'number' &&
    isStr(a.stop_name) &&
    (a.ars_id === null || isStr(a.ars_id)) &&
    typeof a.minutes_before === 'number' &&
    STATUSES.includes(a.status as AlertStatus) &&
    isIso(a.created_at) &&
    isIso(a.expires_at) &&
    optIso(a.triggered_at) &&
    optIso(a.cancelled_at) &&
    (a.last_eta_seconds === null || typeof a.last_eta_seconds === 'number') &&
    isIso(a.last_checked_at)
  );
}

export function parseLocalAlerts(raw: unknown): LocalAlert[] {
  if (typeof raw !== 'object' || raw === null) return [];
  const { version, items } = raw as { version?: unknown; items?: unknown };
  if (version !== 1 || !Array.isArray(items)) return [];
  const seen = new Set<string>();
  const out: LocalAlert[] = [];
  for (const item of items) {
    if (typeof item !== 'object' || item === null) continue;
    const i = item as Record<string, unknown>;
    if (!isAlert(i.alert) || seen.has(i.alert.id)) continue;
    if (!(i.notificationId === null || isStr(i.notificationId))) continue;
    if (!optIso(i.scheduledFor) || typeof i.notified !== 'boolean' || !isIso(i.syncedAt)) continue;
    seen.add(i.alert.id);
    out.push({
      alert: i.alert,
      notificationId: i.notificationId,
      scheduledFor: i.scheduledFor as string | null,
      notified: i.notified,
      syncedAt: i.syncedAt,
    });
    if (out.length === MAX_LOCAL_ALERTS) break;
  }
  return out;
}

/**
 * Startup cleanup (02 §6): drop expired/cancelled, and triggered ones older than 24 h. Expired cards
 * are therefore visible during the run in which they expired and gone on the next launch.
 */
export function cleanupAlerts(items: LocalAlert[], nowMs: number): LocalAlert[] {
  return items.filter((i) => {
    const s = i.alert.status;
    if (s === 'expired' || s === 'cancelled') return false;
    if (s === 'triggered') {
      const at = Date.parse(i.alert.triggered_at ?? i.syncedAt);
      return nowMs - at < TRIGGERED_RETENTION_MS;
    }
    return true;
  });
}

export const alertsStore = createPersistedStore<LocalAlert[]>(
  STORAGE_KEYS.alerts,
  parseLocalAlerts,
  (items) => ({ version: 1, items }),
  [],
);

export const alertsActions = {
  upsert(item: LocalAlert) {
    alertsStore.set((items) => [item, ...items.filter((i) => i.alert.id !== item.alert.id)].slice(0, MAX_LOCAL_ALERTS));
  },
  remove(alertId: string) {
    alertsStore.set((items) => items.filter((i) => i.alert.id !== alertId));
  },
  markNotified(alertId: string) {
    alertsStore.set((items) =>
      items.some((i) => i.alert.id === alertId && !i.notified)
        ? items.map((i) => (i.alert.id === alertId ? { ...i, notified: true } : i))
        : items,
    );
  },
  replaceAll(next: LocalAlert[]) {
    alertsStore.set(() => next);
  },
};

export function useLocalAlerts(): LocalAlert[] {
  return useStore(alertsStore);
}

/** The active alert for this route + stop sequence, if any (S03 button, S02 bell — FR-23). */
export function findActiveAlert(items: LocalAlert[], routeId: string, stopSeq: number): LocalAlert | undefined {
  return items.find((i) => i.alert.route_id === routeId && i.alert.stop_seq === stopSeq && i.alert.status === 'active');
}
