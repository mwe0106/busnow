/**
 * Server ↔ device alert sync, as a pure plan (01 §8-1, 02 §6). Side effects (cancel, present,
 * schedule) are applied by use-alert-sync.ts. Dedupe rule: one local notification per alert.id.
 */
import type { Alert } from '@/api/types';

import type { LocalAlert } from './alerts-store';
import { computeScheduleAt } from './schedule';

export type AlertPlan = {
  next: LocalAlert;
  /** Scheduled notification to cancel. */
  cancel: string | null;
  /** Show a notification right now (server triggered and the scheduled one has not fired). */
  present: boolean;
  /** Schedule a new notification at this epoch ms. */
  scheduleAt: number | null;
};

/** Reschedule only if the new time differs this much from the current one (avoid churn). */
const RESCHEDULE_TOLERANCE_MS = 20_000;

function hasFired(item: LocalAlert, nowMs: number): boolean {
  return item.scheduledFor !== null && Date.parse(item.scheduledFor) <= nowMs;
}

export function planForItem(item: LocalAlert, server: Alert | undefined, nowMs: number, syncedAt: string): AlertPlan | null {
  const keep = (next: LocalAlert, extra: Partial<AlertPlan> = {}): AlertPlan => ({
    next,
    cancel: null,
    present: false,
    scheduleAt: null,
    ...extra,
  });

  // The OS already showed the scheduled notification: remember it so nothing fires twice.
  const fired = hasFired(item, nowMs);
  const notified = item.notified || fired;

  if (!server) {
    // Not on the server any more (restart, cleanup): an active alert can no longer fire → expired.
    if (item.alert.status !== 'active') return keep({ ...item, notified });
    return keep(
      { ...item, alert: { ...item.alert, status: 'expired' }, notificationId: null, scheduledFor: null, notified },
      { cancel: fired ? null : item.notificationId },
    );
  }

  const base: LocalAlert = { ...item, alert: server, syncedAt, notified };

  switch (server.status) {
    case 'triggered':
      if (notified) return keep({ ...base, notificationId: null });
      return keep(
        { ...base, notified: true, notificationId: null, scheduledFor: null },
        { cancel: item.notificationId, present: true },
      );
    case 'expired':
    case 'cancelled':
      return keep({ ...base, notificationId: null, scheduledFor: null }, { cancel: fired ? null : item.notificationId });
    case 'active': {
      if (notified) return keep(base);
      const at = computeScheduleAt(nowMs, server);
      const current = item.scheduledFor ? Date.parse(item.scheduledFor) : null;
      if (at === null) {
        // Too close to schedule: wait for the server's triggered state.
        return keep({ ...base, notificationId: null, scheduledFor: null }, { cancel: item.notificationId });
      }
      if (current !== null && item.notificationId && Math.abs(current - at) < RESCHEDULE_TOLERANCE_MS) {
        return keep(base);
      }
      return keep({ ...base, notificationId: null, scheduledFor: null }, { cancel: item.notificationId, scheduleAt: at });
    }
  }
}

/** Plans for every local alert, plus server alerts this device does not know yet. */
export function reconcileAlerts(local: LocalAlert[], server: Alert[], nowMs: number): AlertPlan[] {
  const syncedAt = new Date(nowMs).toISOString();
  const byId = new Map(server.map((a) => [a.id, a]));
  const plans: AlertPlan[] = [];
  for (const item of local) {
    const plan = planForItem(item, byId.get(item.alert.id), nowMs, syncedAt);
    if (plan) plans.push(plan);
    byId.delete(item.alert.id);
  }
  for (const alert of byId.values()) {
    if (alert.status === 'cancelled') continue;
    const item: LocalAlert = {
      alert,
      notificationId: null,
      scheduledFor: null,
      notified: alert.status !== 'active',
      syncedAt,
    };
    const at = alert.status === 'active' ? computeScheduleAt(nowMs, alert) : null;
    plans.push({ next: item, cancel: null, present: false, scheduleAt: at });
  }
  return plans;
}
