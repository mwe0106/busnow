/**
 * Notification payload ↔ deep link (02 §6, SEC-21). The payload is validated with the same rules as
 * route parameters; anything else is ignored (the app stays where it is).
 */
import { isNumericId, isUuidV4, parseSeq } from '@/constants/validation';
import { routeHref } from '@/lib/route-params';

export type ArrivalNotificationData = {
  type: 'arrival_alert';
  alert_id: string;
  route_id: string;
  stop_id: string;
  stop_seq: number;
};

export function parseNotificationData(raw: unknown): ArrivalNotificationData | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const d = raw as Record<string, unknown>;
  if (d.type !== 'arrival_alert') return null;
  if (!isUuidV4(d.alert_id) || !isNumericId(d.route_id) || !isNumericId(d.stop_id)) return null;
  const seq = parseSeq(d.stop_seq);
  if (seq === null || typeof d.stop_seq !== 'number') return null;
  return { type: 'arrival_alert', alert_id: d.alert_id, route_id: d.route_id, stop_id: d.stop_id, stop_seq: seq };
}

export function notificationHref(data: ArrivalNotificationData): string {
  return routeHref(data.route_id, data.stop_id, data.stop_seq);
}
