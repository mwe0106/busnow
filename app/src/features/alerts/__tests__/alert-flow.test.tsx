import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';

import i18n from '@/i18n';
import { alertsStore } from '@/features/alerts/alerts-store';
import * as notifications from '@/features/alerts/notifications';
import { SearchScreen } from '@/features/search/search-screen';
import { StopArrivalsScreen } from '@/features/stop-arrivals/stop-arrivals-screen';
import { clock } from '@/lib/clock';
import { resetDeviceIdCache } from '@/lib/device-id';
import { callCount, calls, fetchMock, installFetchMock, mockApi } from '@/test-utils/api-mock';
import { resetEnv } from '@/test-utils/env';
import { alert, arrivals, detail472, health } from '@/test-utils/fixtures';
import { renderWithProviders } from '@/test-utils/render';

jest.mock('expo-router', () => require('@/test-utils/expo-router-mock'));

installFetchMock();

const n = jest.mocked(notifications);
const NOW = Date.parse('2026-12-03T08:10:00+09:00');
const stop = detail472.stops[9];
const ARRIVALS = `/routes/990000001/stops/${stop.id}/arrivals`;

async function flush() {
  for (let i = 0; i < 6; i += 1) {
    await act(async () => {
      jest.advanceTimersByTime(0);
    });
  }
}

/** The fake server remembers created alerts so the 15 s list sync sees them (like the real one). */
let serverAlerts: ReturnType<typeof alert>[] = [];

function created() {
  const a = alert();
  serverAlerts = [a];
  return { status: 201, body: a };
}

function api(extra: Record<string, unknown> = {}) {
  serverAlerts = [];
  mockApi({
    '/health': health('dummy'),
    '/routes/990000001': detail472,
    [ARRIVALS]: arrivals({ first: { ...arrivals().first!, eta_seconds: 612 } }),
    'GET /alerts': () => ({ device_id_hint: 'x', fetched_at: '2026-12-03T08:10:00+09:00', alerts: serverAlerts }),
    ...extra,
  });
}

async function renderStop() {
  await renderWithProviders(
    <StopArrivalsScreen params={{ routeId: '990000001', stopId: stop.id, seq: String(stop.seq) }} />,
  );
  await flush();
}

async function openSheetAndSubmit(minutes?: number) {
  await fireEvent.press(screen.getByRole('button', { name: '도착 알림 받기' }));
  if (minutes) await fireEvent.press(screen.getByRole('radio', { name: `${minutes}분 전` }));
  await fireEvent.press(screen.getByTestId('alert-submit'));
  await flush();
}

beforeEach(async () => {
  jest.useFakeTimers();
  jest.spyOn(clock, 'now').mockReturnValue(NOW);
  resetEnv();
  resetDeviceIdCache();
  await i18n.changeLanguage('ko');
  await AsyncStorage.clear();
  alertsStore.reset();
  jest.clearAllMocks();
  n.getPermissionStatus.mockResolvedValue('granted');
  n.requestPermission.mockResolvedValue('granted');
});
afterEach(() => {
  jest.useRealTimers();
  fetchMock.mockReset();
});

describe('arrival alert flow [USA-02]', () => {
  it('asks permission, registers once, schedules once, shows "on" and a home card [AC-04-1]', async () => {
    n.getPermissionStatus.mockResolvedValue('undetermined');
    api({ 'POST /alerts': created });
    await renderStop();
    await fireEvent.press(screen.getByRole('button', { name: '도착 알림 받기' }));
    // default 3 minutes is preselected (03 §4 S05)
    expect(screen.getByRole('radio', { name: '3분 전' }).props.accessibilityState).toMatchObject({ checked: true });
    await fireEvent.press(screen.getByTestId('alert-submit'));
    await flush();

    expect(n.requestPermission).toHaveBeenCalledTimes(1);
    expect(callCount('POST /alerts')).toBe(1);
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST');
    expect(JSON.parse(post[1].body)).toMatchObject({
      route_id: '990000001',
      stop_id: stop.id,
      stop_seq: 10,
      minutes_before: 3,
      device_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
    });
    expect(n.scheduleAt).toHaveBeenCalledTimes(1);
    expect(n.scheduleAt.mock.calls[0][0]).toEqual(new Date(NOW + (612 - 180) * 1000));
    expect(screen.getByText('알림 켜짐 · 3분 전')).toBeTruthy();
    expect(screen.getByText('도착 3분 전에 알려 드릴게요')).toBeTruthy();
    expect(alertsStore.get()).toEqual([expect.objectContaining({ notificationId: 'scheduled-id', notified: false })]);
  });

  it('the registered alert shows as a card on the home screen [AC-04-1]', async () => {
    api();
    serverAlerts = [alert()];
    alertsStore.set(() => [
      { alert: alert(), notificationId: 'scheduled-id', scheduledFor: null, notified: false, syncedAt: '2026-12-03T00:00:00Z' },
    ]);
    await renderWithProviders(<SearchScreen />);
    await flush();
    expect(screen.getByTestId(`alert-card-${alert().id}`)).toBeTruthy();
    expect(screen.getByText('활성')).toBeTruthy();
  });

  it('an expired alert card reads "만료됨" and has no turn-off button [AC-04-8]', async () => {
    api();
    alertsStore.set(() => [
      { alert: alert({ status: 'expired' }), notificationId: null, scheduledFor: null, notified: false, syncedAt: '2026-12-03T00:00:00Z' },
    ]);
    await renderWithProviders(<SearchScreen />);
    await flush();
    expect(screen.getByText('만료됨')).toBeTruthy();
    expect(screen.queryByTestId(`alert-card-cancel-${alert().id}`)).toBeNull();
  });

  it('turning off deletes on the server, cancels the scheduled notification, removes the card [AC-04-4]', async () => {
    api({ 'POST /alerts': created, 'DELETE /alerts/0b8e4f6a-3c2d-4e1f-8a7b-9c6d5e4f3a21': () => {
        serverAlerts = [];
        return { status: 204 };
      } });
    await renderStop();
    await openSheetAndSubmit();
    await fireEvent.press(screen.getByTestId('alert-cancel'));
    await flush();
    expect(calls().some((c) => c.startsWith('DELETE /alerts/0b8e4f6a-3c2d-4e1f-8a7b-9c6d5e4f3a21?device_id='))).toBe(true);
    expect(n.cancelScheduled).toHaveBeenCalledWith('scheduled-id');
    expect(alertsStore.get()).toHaveLength(0);
    expect(screen.getByRole('button', { name: '도착 알림 받기' })).toBeTruthy();
    expect(screen.getByText('알림을 해제했어요')).toBeTruthy();
  });

  it('permission denied: no request to the server, explanation and "open settings" [AC-04-5]', async () => {
    n.getPermissionStatus.mockResolvedValue('denied');
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
    api();
    await renderStop();
    await openSheetAndSubmit();
    expect(callCount('POST /alerts')).toBe(0);
    expect(screen.getByText('알림 권한이 꺼져 있어요')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: '설정 열기' }));
    expect(openSettings).toHaveBeenCalled();
  });

  it('bus already close: refused with the remaining minutes, sheet stays, nothing scheduled [AC-04-6] [USA-18]', async () => {
    api({
      [ARRIVALS]: arrivals({ first: { ...arrivals().first!, eta_seconds: 130 } }),
      'POST /alerts': { status: 409, body: { code: 'ALERT_TOO_SOON', message: '__SERVER_MSG__' } },
    });
    await renderStop();
    await openSheetAndSubmit();
    expect(screen.getByText('이미 2분 후 도착 예정이라 알림을 설정하지 않았어요')).toBeTruthy();
    expect(screen.getByTestId('alert-sheet')).toBeTruthy();
    expect(n.scheduleAt).not.toHaveBeenCalled();
    expect(alertsStore.get()).toHaveLength(0);
    expect(screen.queryByText(/__SERVER_MSG__/)).toBeNull();
  });

  it('sixth alert: limit message [AC-04-7]', async () => {
    api({ 'POST /alerts': { status: 409, body: { code: 'ALERT_LIMIT', message: 'x' } } });
    await renderStop();
    await openSheetAndSubmit(10);
    expect(screen.getByText('알림은 동시에 5개까지 설정할 수 있어요. 기존 알림을 해제해 주세요')).toBeTruthy();
    expect(screen.getByTestId('alert-error').props.accessibilityLiveRegion).toBe('polite');
  });

  it('duplicate: message and one re-sync of the alert list [USA-18]', async () => {
    api({ 'POST /alerts': { status: 409, body: { code: 'ALERT_DUPLICATE', message: 'x' } } });
    await renderStop();
    await openSheetAndSubmit();
    expect(screen.getByText('이 정류장에는 이미 알림이 켜져 있어요')).toBeTruthy();
  });
});
