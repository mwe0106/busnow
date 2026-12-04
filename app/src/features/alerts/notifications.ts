/**
 * expo-notifications wrapper (06 F4) — the only file that imports expo-notifications. Local
 * notifications only (V1, 01 D2); remote push (FCM) goes behind push-registrar.ts in V2.
 */
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';

export const ALERT_CHANNEL_ID = 'arrival-alerts';

export type PermissionStatus = 'granted' | 'denied' | 'undetermined';

export type NotificationPayload = Record<string, unknown>;

export type LocalNotification = { title: string; body: string; data: NotificationPayload };

/** Foreground presentation + Android channel (created before asking — Android 13 rule). */
export async function configureNotifications(channelName: string): Promise<void> {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldPlaySound: true,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(ALERT_CHANNEL_ID, {
      name: channelName,
      importance: AndroidImportance.HIGH,
    });
  }
}

function toStatus(p: { status: string; granted?: boolean; canAskAgain?: boolean }): PermissionStatus {
  if (p.granted || p.status === 'granted') return 'granted';
  if (p.status === 'denied' && p.canAskAgain === false) return 'denied';
  if (p.status === 'denied') return 'denied';
  return 'undetermined';
}

export async function getPermissionStatus(): Promise<PermissionStatus> {
  try {
    return toStatus(await Notifications.getPermissionsAsync());
  } catch {
    return 'undetermined';
  }
}

export async function requestPermission(): Promise<PermissionStatus> {
  try {
    return toStatus(await Notifications.requestPermissionsAsync());
  } catch {
    return 'denied';
  }
}

/** Schedules at an absolute time; returns the notification id. */
export async function scheduleAt(at: Date, n: LocalNotification): Promise<string> {
  return Notifications.scheduleNotificationAsync({
    content: { title: n.title, body: n.body, data: n.data },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: ALERT_CHANNEL_ID },
  });
}

export async function presentNow(n: LocalNotification): Promise<string> {
  return Notifications.scheduleNotificationAsync({
    content: { title: n.title, body: n.body, data: n.data },
    trigger: Platform.OS === 'android' ? { channelId: ALERT_CHANNEL_ID } : null,
  });
}

export async function cancelScheduled(id: string | null | undefined): Promise<void> {
  if (!id) return;
  try {
    await Notifications.cancelScheduledNotificationAsync(id);
  } catch {
    // already fired or gone
  }
}

export function addResponseListener(listener: (data: unknown) => void): () => void {
  const sub = Notifications.addNotificationResponseReceivedListener((response) =>
    listener(response.notification.request.content.data),
  );
  return () => sub.remove();
}

export function addReceivedListener(listener: (data: unknown) => void): () => void {
  const sub = Notifications.addNotificationReceivedListener((notification) =>
    listener(notification.request.content.data),
  );
  return () => sub.remove();
}

/** Cold start: the tap that launched the app, if any. */
export function getLastResponseData(): unknown {
  try {
    return Notifications.getLastNotificationResponse()?.notification.request.content.data ?? null;
  } catch {
    return null;
  }
}

export function clearLastResponse(): void {
  try {
    Notifications.clearLastNotificationResponse();
  } catch {
    // ignore
  }
}
