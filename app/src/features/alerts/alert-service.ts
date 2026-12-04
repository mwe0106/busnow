/**
 * Alert use cases: register (S05), cancel, sync with the server, and re-schedule on language change.
 * Uses only wrappers (notifications.ts, device-id, api/alerts) so tests mock those.
 */
import type { TFunction } from 'i18next';

import { createAlert, deleteAlert, listAlerts } from '@/api/alerts';
import { ApiError, type ApiErrorCode } from '@/api/client';
import type { Alert } from '@/api/types';
import type { AlertMinutes } from '@/constants/config';
import { now } from '@/lib/clock';
import { getDeviceId } from '@/lib/device-id';

import { alertsActions, alertsStore, type LocalAlert } from './alerts-store';
import * as notifications from './notifications';
import type { ArrivalNotificationData } from './notification-data';
import { type AlertPlan, reconcileAlerts } from './reconcile';
import { computeScheduleAt } from './schedule';

/** Notification text: no device id or alert id in what the user sees (SEC-24). */
export function buildNotification(
  t: TFunction,
  alert: Alert,
  mode: 'scheduled' | 'now',
): notifications.LocalNotification {
  const data: ArrivalNotificationData = {
    type: 'arrival_alert',
    alert_id: alert.id,
    route_id: alert.route_id,
    stop_id: alert.stop_id,
    stop_seq: alert.stop_seq,
  };
  const minutes =
    mode === 'scheduled' ? alert.minutes_before : Math.floor((alert.last_eta_seconds ?? 0) / 60);
  return {
    title: t('alert.notificationTitle', { route: alert.route_name }),
    body:
      minutes >= 1
        ? t('alert.notificationBody', { min: minutes, stop: alert.stop_name })
        : t('alert.notificationBodySoon', { stop: alert.stop_name }),
    data,
  };
}

async function schedule(t: TFunction, alert: Alert, atMs: number): Promise<{ id: string | null; at: string | null }> {
  try {
    const id = await notifications.scheduleAt(new Date(atMs), buildNotification(t, alert, 'scheduled'));
    return { id, at: new Date(atMs).toISOString() };
  } catch {
    return { id: null, at: null }; // the server-triggered path still notifies at sync time
  }
}

export type RegisterOutcome =
  | { kind: 'registered'; item: LocalAlert }
  | { kind: 'permissionDenied' }
  | { kind: 'refused'; code: ApiErrorCode };

/**
 * S05 flow (05 §2-4): permission → POST → schedule → save. Throws only for unexpected failures; the
 * server's refusals (409/503/404/422 …) come back as `refused` so the sheet stays open with a message.
 */
export async function registerAlert(
  t: TFunction,
  input: { routeId: string; stopId: string; stopSeq: number; minutes: AlertMinutes },
): Promise<RegisterOutcome> {
  let permission = await notifications.getPermissionStatus();
  if (permission === 'undetermined') permission = await notifications.requestPermission();
  if (permission !== 'granted') return { kind: 'permissionDenied' };

  const deviceId = await getDeviceId();
  let alert: Alert;
  try {
    alert = await createAlert({
      device_id: deviceId,
      route_id: input.routeId,
      stop_id: input.stopId,
      stop_seq: input.stopSeq,
      minutes_before: input.minutes,
    });
  } catch (error) {
    if (error instanceof ApiError) return { kind: 'refused', code: error.code };
    throw error;
  }

  const at = computeScheduleAt(now(), alert);
  const scheduled = at === null ? { id: null, at: null } : await schedule(t, alert, at);
  const item: LocalAlert = {
    alert,
    notificationId: scheduled.id,
    scheduledFor: scheduled.at,
    notified: false,
    syncedAt: new Date(now()).toISOString(),
  };
  alertsActions.upsert(item);
  return { kind: 'registered', item };
}

/** Turn an alert off: server delete (404 = already gone), cancel the scheduled one, drop locally. */
export async function cancelAlert(item: LocalAlert): Promise<void> {
  if (item.alert.status === 'active') {
    const deviceId = await getDeviceId();
    try {
      await deleteAlert(item.alert.id, deviceId);
    } catch (error) {
      if (!(error instanceof ApiError && error.code === 'NOT_FOUND')) throw error;
    }
  }
  await notifications.cancelScheduled(item.notificationId);
  alertsActions.remove(item.alert.id);
}

/** Applies reconcile plans: cancel → present → schedule, then stores the result in one update. */
export async function applyPlans(t: TFunction, plans: AlertPlan[]): Promise<void> {
  const next: LocalAlert[] = [];
  for (const plan of plans) {
    let item = plan.next;
    if (plan.cancel) await notifications.cancelScheduled(plan.cancel);
    if (plan.present) {
      try {
        await notifications.presentNow(buildNotification(t, item.alert, 'now'));
      } catch {
        // could not show; still marked notified so it is not retried forever
      }
    }
    if (plan.scheduleAt !== null) {
      const scheduled = await schedule(t, item.alert, plan.scheduleAt);
      item = { ...item, notificationId: scheduled.id, scheduledFor: scheduled.at };
    }
    next.push(item);
  }
  // Keep alerts added locally while the request was in flight.
  const known = new Set(next.map((i) => i.alert.id));
  const added = alertsStore.get().filter((i) => !known.has(i.alert.id));
  alertsActions.replaceAll([...added, ...next]);
}

/** One sync round with an already fetched server list. */
export async function syncWithServer(t: TFunction, server: Alert[]): Promise<void> {
  await applyPlans(t, reconcileAlerts(alertsStore.get(), server, now()));
}

export async function fetchAndSync(t: TFunction, signal?: AbortSignal): Promise<void> {
  const deviceId = await getDeviceId();
  const list = await listAlerts(deviceId, signal);
  await syncWithServer(t, list.alerts);
}

/** Language changed: re-schedule pending notifications with text in the new language (SC-06 5). */
export async function rescheduleForLanguage(t: TFunction): Promise<void> {
  const nowMs = now();
  const plans: AlertPlan[] = alertsStore.get().map((item) => {
    const pending =
      item.alert.status === 'active' &&
      !item.notified &&
      item.notificationId !== null &&
      item.scheduledFor !== null &&
      Date.parse(item.scheduledFor) > nowMs;
    return pending
      ? {
          next: { ...item, notificationId: null, scheduledFor: null },
          cancel: item.notificationId,
          present: false,
          scheduleAt: Date.parse(item.scheduledFor as string),
        }
      : { next: item, cancel: null, present: false, scheduleAt: null };
  });
  await applyPlans(t, plans);
}
