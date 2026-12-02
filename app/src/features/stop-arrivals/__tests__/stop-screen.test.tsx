import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, screen } from '@testing-library/react-native';

import i18n from '@/i18n';
import { queryKeys } from '@/api/query-keys';
import { alertsStore } from '@/features/alerts/alerts-store';
import { StopArrivalsScreen } from '@/features/stop-arrivals/stop-arrivals-screen';
import { callCount, fetchMock, installFetchMock, mockApi } from '@/test-utils/api-mock';
import { resetEnv, setEnv } from '@/test-utils/env';
import { arrivals, detail472, FETCHED_AT, health } from '@/test-utils/fixtures';
import { renderWithProviders, testQueryClient } from '@/test-utils/render';

jest.mock('expo-router', () => require('@/test-utils/expo-router-mock'));

installFetchMock();

const stop = detail472.stops[9];
const params = { routeId: '990000001', stopId: stop.id, seq: String(stop.seq) };
const ARRIVALS = `/routes/990000001/stops/${stop.id}/arrivals`;

async function flush() {
  for (let i = 0; i < 6; i += 1) {
    await act(async () => {
      jest.advanceTimersByTime(0);
    });
  }
}

async function renderStop(client = testQueryClient()) {
  const result = await renderWithProviders(<StopArrivalsScreen params={params} />, client);
  await flush();
  return result;
}

beforeEach(async () => {
  jest.useFakeTimers();
  resetEnv();
  await i18n.changeLanguage('ko');
  await AsyncStorage.clear();
  alertsStore.reset();
});
afterEach(() => {
  jest.useRealTimers();
  fetchMock.mockReset();
});

describe('S03 stop arrivals', () => {
  it('shows stop name, ARS, direction and two arrivals [AC-03-1]', async () => {
    mockApi({ '/health': health('dummy'), '/routes/990000001': detail472, [ARRIVALS]: arrivals() });
    await renderStop();
    expect(screen.getByText(stop.name)).toBeTruthy();
    expect(screen.getByText(`정류장 번호 ${stop.ars_id} · 신촌역 방면`)).toBeTruthy();
    expect(screen.getByText('3분 후')).toBeTruthy();
    expect(screen.getByText('2정거장 전')).toBeTruthy();
    expect(screen.getByText('11분 후')).toBeTruthy();
    expect(screen.getByText('6정거장 전')).toBeTruthy();
    expect(screen.getByText('마지막 갱신 08:10:00')).toBeTruthy();
    expect(screen.getByTestId('arrival-first').props.accessibilityLabel).toBe(
      '첫 번째 버스, 3분 후, 2정거장 전, 차량 1322, 혼잡도 보통, 저상버스',
    );
    expect(callCount(`${ARRIVALS}?seq=10`)).toBe(1);
  });

  it('first bus is the last bus → "막차" and "다음 버스 없음" [AC-03-3]', async () => {
    const data = arrivals();
    mockApi({
      '/health': health('live'),
      '/routes/990000001': detail472,
      [ARRIVALS]: { ...data, first: { ...data.first!, is_last_bus: true }, second: null },
    });
    await renderStop();
    expect(screen.getByText('막차')).toBeTruthy();
    expect(screen.getByText('다음 버스 없음')).toBeTruthy();
  });

  it('English wording, Korean stop name with stop number, server message never shown [AC-03-4] [SEC-24]', async () => {
    await i18n.changeLanguage('en');
    mockApi({ '/health': health('live'), '/routes/990000001': detail472, [ARRIVALS]: arrivals() });
    await renderStop();
    expect(screen.getByText('Arriving in 3 min')).toBeTruthy();
    expect(screen.getByText('2 stops away')).toBeTruthy();
    expect(screen.getByText(stop.name)).toBeTruthy();
    expect(screen.getByText(`Stop no. ${stop.ars_id} · toward 신촌역`)).toBeTruthy();
    expect(screen.queryByText(/__SERVER_MSG__/)).toBeNull();
  });

  it('service ended: no buses text and a disabled alert button with the reason [AC-04-9] [USA-17]', async () => {
    mockApi({
      '/health': health('live'),
      '/routes/990000001': detail472,
      [ARRIVALS]: arrivals({ service_status: 'ended', first: null, second: null }),
    });
    await renderStop();
    expect(screen.getByText('운행 중인 버스가 없어요')).toBeTruthy();
    expect(screen.getByText('첫차 04:10')).toBeTruthy();
    const button = screen.getByRole('button', { name: '도착 알림 받기' });
    expect(button.props.accessibilityState).toMatchObject({ disabled: true });
    expect(button.props.accessibilityHint).toBe('운행 중인 버스가 없어 알림을 설정할 수 없어요');
    expect(screen.getByTestId('alert-disabled-reason')).toBeTruthy();
  });

  it('offline: banner, last values kept with an outdated badge, alert disabled [EX-01] [USA-09]', async () => {
    mockApi({ '/health': health('live'), '/routes/990000001': detail472, [ARRIVALS]: arrivals() });
    await renderStop();
    await act(async () => setEnv({ online: false }));
    await flush();
    expect(screen.getByTestId('banner-offline')).toBeTruthy();
    expect(screen.getByText('3분 후')).toBeTruthy();
    expect(screen.getAllByTestId('stale-badge').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: '도착 알림 받기' }).props.accessibilityHint).toBe('연결 후 설정할 수 있어요');
  });

  it('reuses the cached route detail from S02: no second detail request [NFR-03] [USA-34]', async () => {
    const client = testQueryClient();
    client.setQueryData(queryKeys.routeDetail('990000001'), detail472);
    mockApi({ '/health': health('live'), '/routes/990000001': detail472, [ARRIVALS]: { ...arrivals(), fetched_at: FETCHED_AT } });
    await renderStop(client);
    expect(screen.getByText(stop.name)).toBeTruthy();
    expect(callCount('GET /routes/990000001?')).toBe(0);
    expect(fetchMock.mock.calls.filter(([u]) => String(u).endsWith('/routes/990000001'))).toHaveLength(0);
  });
});
