import { act, renderHook } from '@testing-library/react-native';

import { alertsStore } from '@/features/alerts/alerts-store';
import * as notifications from '@/features/alerts/notifications';
import { useNotificationRouting } from '@/features/alerts/use-notification-routing';
import { router } from '@/test-utils/expo-router-mock';

jest.mock('expo-router', () => require('@/test-utils/expo-router-mock'));

const n = jest.mocked(notifications);
const data = {
  type: 'arrival_alert',
  alert_id: '0b8e4f6a-3c2d-4e1f-8a7b-9c6d5e4f3a21',
  route_id: '990000001',
  stop_id: '991000110',
  stop_seq: 10,
};

beforeEach(() => {
  jest.clearAllMocks();
  alertsStore.reset();
});

it('cold start: the tap that opened the app goes to the route at that stop [AC-04-3]', async () => {
  n.getLastResponseData.mockReturnValueOnce(data);
  await renderHook(() => useNotificationRouting());
  expect(router.push).toHaveBeenCalledWith('/routes/990000001?stop=991000110&seq=10');
  expect(n.clearLastResponse).toHaveBeenCalled();
});

it('a tap while running navigates; an invalid payload does nothing [SEC-21]', async () => {
  let listener: (raw: unknown) => void = () => undefined;
  n.addResponseListener.mockImplementation((cb) => {
    listener = cb;
    return () => undefined;
  });
  await renderHook(() => useNotificationRouting());
  await act(async () => listener({ ...data, route_id: '../settings' }));
  expect(router.push).not.toHaveBeenCalled();
  await act(async () => listener(data));
  expect(router.push).toHaveBeenCalledTimes(1);
});
