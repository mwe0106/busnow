import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, screen } from '@testing-library/react-native';

import i18n from '@/i18n';
import { alertsStore } from '@/features/alerts/alerts-store';
import { StopArrivalsScreen } from '@/features/stop-arrivals/stop-arrivals-screen';
import { fetchMock, installFetchMock, mockApi } from '@/test-utils/api-mock';
import { resetEnv } from '@/test-utils/env';
import { router } from '@/test-utils/expo-router-mock';
import { arrivals, detail472, health } from '@/test-utils/fixtures';
import { renderWithProviders } from '@/test-utils/render';

jest.mock('expo-router', () => require('@/test-utils/expo-router-mock'));

installFetchMock();

const stop = detail472.stops[9];

beforeEach(async () => {
  jest.useFakeTimers();
  resetEnv();
  await i18n.changeLanguage('ko');
  await AsyncStorage.clear();
  alertsStore.reset();
  router.push.mockReset();
});
afterEach(() => {
  jest.useRealTimers();
  fetchMock.mockReset();
});

describe('S03 → S08 (FR-40, Could)', () => {
  it('"all routes at this stop" opens the stop board with the stop number hint; sheet shows route context', async () => {
    mockApi({
      '/health': health('live'),
      '/routes/990000001': detail472,
      [`/routes/990000001/stops/${stop.id}/arrivals`]: arrivals(),
    });
    await renderWithProviders(<StopArrivalsScreen params={{ routeId: '990000001', stopId: stop.id, seq: String(stop.seq) }} />);
    for (let i = 0; i < 6; i += 1) {
      await act(async () => {
        jest.advanceTimersByTime(0);
      });
    }
    await fireEvent.press(screen.getByTestId('view-stop-board'));
    expect(router.push).toHaveBeenCalledWith(`/stops/${stop.id}?ars=${stop.ars_id}`);
    await fireEvent.press(screen.getByRole('button', { name: '도착 알림 받기' }));
    expect(screen.getByTestId('alert-sheet-context').props.accessibilityLabel).toBe(
      `472번 간선, 신촌역 방면, ${stop.name} · 정류장 번호 ${stop.ars_id}`,
    );
  });
});
