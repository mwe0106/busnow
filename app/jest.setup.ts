/**
 * Jest setup: native modules are replaced with in-memory fakes so tests never touch a device or the
 * network (06 §1-4). Screen-state hooks (online, screen active) read a test-controlled store.
 */

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

jest.mock('@react-native-community/netinfo', () => require('@react-native-community/netinfo/jest/netinfo-mock.js'));

jest.mock('expo-secure-store', () => {
  const store = new Map<string, string>();
  return {
    __store: store,
    getItemAsync: jest.fn(async (key: string) => store.get(key) ?? null),
    setItemAsync: jest.fn(async (key: string, value: string) => {
      store.set(key, value);
    }),
    deleteItemAsync: jest.fn(async (key: string) => {
      store.delete(key);
    }),
  };
});

jest.mock('expo-crypto', () => ({
  randomUUID: jest.fn(() => require('crypto').randomUUID()),
}));

jest.mock('./src/features/alerts/notifications', () => ({
  ALERT_CHANNEL_ID: 'arrival-alerts',
  configureNotifications: jest.fn(async () => undefined),
  getPermissionStatus: jest.fn(async () => 'granted'),
  requestPermission: jest.fn(async () => 'granted'),
  scheduleAt: jest.fn(async () => 'scheduled-id'),
  presentNow: jest.fn(async () => 'presented-id'),
  cancelScheduled: jest.fn(async () => undefined),
  addResponseListener: jest.fn(() => () => undefined),
  addReceivedListener: jest.fn(() => () => undefined),
  getLastResponseData: jest.fn(() => null),
  clearLastResponse: jest.fn(),
}));

jest.mock('./src/lib/use-online-status', () => ({
  useOnlineStatus: () => require('./src/test-utils/env').useEnv('online'),
}));

jest.mock('./src/lib/use-is-screen-active', () => ({
  useIsScreenActive: () => require('./src/test-utils/env').useEnv('screenActive'),
}));
