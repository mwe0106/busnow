import type { Alert } from '@/api/types';

/**
 * When the local notification should fire (02 §6): device now + (eta − minutes_before×60) s.
 * Null when that moment has already passed or the eta is unknown — then the app waits for the
 * server's `triggered` state and shows the notification at sync time.
 */
export function computeScheduleAt(nowMs: number, alert: Pick<Alert, 'last_eta_seconds' | 'minutes_before'>): number | null {
  if (alert.last_eta_seconds == null) return null;
  const leadSeconds = alert.last_eta_seconds - alert.minutes_before * 60;
  if (leadSeconds <= 0) return null;
  return nowMs + leadSeconds * 1000;
}
