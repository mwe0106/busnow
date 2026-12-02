import { useRootNavigationState, useRouter } from 'expo-router';
import { useEffect } from 'react';

import { alertsActions } from './alerts-store';
import { notificationHref, parseNotificationData } from './notification-data';
import * as notifications from './notifications';

/**
 * Notification tap → route detail at that stop (FR-14), including a cold start. Invalid payloads are
 * ignored (SEC-21). A received notification marks its alert as notified (dedupe, AC-04-2).
 */
export function useNotificationRouting(): void {
  const router = useRouter();
  const navReady = !!useRootNavigationState()?.key;

  useEffect(() => {
    if (!navReady) return;
    const open = (raw: unknown) => {
      const data = parseNotificationData(raw);
      if (!data) return;
      alertsActions.markNotified(data.alert_id);
      router.push(notificationHref(data) as never);
    };
    const initial = notifications.getLastResponseData();
    if (initial) {
      notifications.clearLastResponse();
      open(initial);
    }
    const offResponse = notifications.addResponseListener((raw) => {
      notifications.clearLastResponse();
      open(raw);
    });
    const offReceived = notifications.addReceivedListener((raw) => {
      const data = parseNotificationData(raw);
      if (data) alertsActions.markNotified(data.alert_id);
    });
    return () => {
      offResponse();
      offReceived();
    };
  }, [navReady, router]);
}
