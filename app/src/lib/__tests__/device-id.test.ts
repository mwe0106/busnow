import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';

import { UUID_V4_PATTERN } from '@/constants/validation';
import { DEVICE_ID_KEY, getDeviceId, resetDeviceIdCache } from '@/lib/device-id';

const store = (SecureStore as unknown as { __store: Map<string, string> }).__store;

beforeEach(() => {
  store.clear();
  resetDeviceIdCache();
});

it('creates a UUID v4 once, keeps it in SecureStore only, never Math.random [SEC-13]', async () => {
  const random = jest.spyOn(Math, 'random');
  const setItem = jest.spyOn(AsyncStorage, 'setItem');
  const id = await getDeviceId();
  expect(id).toMatch(UUID_V4_PATTERN);
  expect(store.get(DEVICE_ID_KEY)).toBe(id);
  expect(await getDeviceId()).toBe(id);
  resetDeviceIdCache();
  expect(await getDeviceId()).toBe(id); // read back from SecureStore
  expect(random).not.toHaveBeenCalled();
  expect(setItem).not.toHaveBeenCalled();
});

it('replaces a corrupt stored id', async () => {
  store.set(DEVICE_ID_KEY, 'not-a-uuid');
  const id = await getDeviceId();
  expect(id).toMatch(UUID_V4_PATTERN);
});
