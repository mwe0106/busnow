/**
 * Remote push seam (01 D2). V1 has no Firebase project, so registration is a no-op and the server's
 * `Notifier` only logs. V2: implement with expo-notifications `getDevicePushTokenAsync()` and send the
 * FCM token to a new `PUT /devices/{device_id}` endpoint — screens and alert flow stay the same.
 */
export interface PushRegistrar {
  /** Returns the push token registered for this device, or null when remote push is unavailable. */
  register(deviceId: string): Promise<string | null>;
}

export const noopPushRegistrar: PushRegistrar = {
  register: async () => null,
};

export const pushRegistrar: PushRegistrar = noopPushRegistrar;
