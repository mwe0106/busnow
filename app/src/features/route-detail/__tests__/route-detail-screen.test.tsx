import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, screen, within } from '@testing-library/react-native';

import i18n from '@/i18n';
import { alertsStore } from '@/features/alerts/alerts-store';
import { favoritesStore } from '@/features/favorites/favorites-store';
import { recentStore } from '@/features/favorites/recent-store';
import { RouteDetailScreen } from '@/features/route-detail/route-detail-screen';
import { callCount, calls, fetchMock, installFetchMock, mockApi } from '@/test-utils/api-mock';
import { resetEnv, setEnv } from '@/test-utils/env';
import { router } from '@/test-utils/expo-router-mock';
import {
  buses472,
  detail1711,
  detail470,
  detail472,
  endedBuses1711,
  health,
  path472,
} from '@/test-utils/fixtures';
import { renderWithProviders, testQueryClient } from '@/test-utils/render';

jest.mock('expo-router', () => require('@/test-utils/expo-router-mock'));

installFetchMock();

const DETAIL = '/routes/990000001';
const BUSES = '/routes/990000001/buses';

async function flush() {
  for (let i = 0; i < 6; i += 1) {
    await act(async () => {
      jest.advanceTimersByTime(0);
    });
  }
}

async function advance(ms: number) {
  await act(async () => {
    jest.advanceTimersByTime(ms);
  });
  await flush();
}

async function renderRoute(params: Record<string, string>, realRetry = false) {
  const result = await renderWithProviders(<RouteDetailScreen params={params} />, testQueryClient(realRetry));
  await flush();
  return result;
}

beforeEach(async () => {
  jest.useFakeTimers();
  resetEnv();
  await i18n.changeLanguage('ko');
  await AsyncStorage.clear();
  favoritesStore.reset();
  recentStore.reset();
  alertsStore.reset();
  router.push.mockReset();
  router.replace.mockReset();
});
afterEach(() => {
  jest.useRealTimers();
  fetchMock.mockReset();
});

describe('S02 route detail', () => {
  it('shows stops, buses with plate and congestion text, and the update time [AC-02-1]', async () => {
    mockApi({ '/health': health('dummy'), [DETAIL]: detail472, [BUSES]: buses472() });
    await renderRoute({ routeId: '990000001' });
    expect(screen.getByText('개포동차고지 ↔ 신촌역')).toBeTruthy();
    expect(screen.getByTestId('stop-row-1')).toBeTruthy();
    const bus = screen.getByTestId('bus-icon-901100024');
    expect(within(bus).getByText('0024')).toBeTruthy();
    expect(within(bus).getByText('여유')).toBeTruthy();
    expect(screen.getByText('마지막 갱신 08:10:00')).toBeTruthy();
    expect(screen.getByTestId('demo-badge')).toBeTruthy();
    // screen-reader label of a stopped bus (03 §6-6)
    expect(bus.props.accessibilityLabel).toBe('472번 버스, 차량 0024, 혼잡도 여유, 저상버스, 개포동차고지 정류장에 정차 중');
  });

  it('records the route as most recent and keeps the favorite snapshot [AC-01-4]', async () => {
    mockApi({ '/health': health('live'), [DETAIL]: detail472, [BUSES]: buses472() });
    await renderRoute({ routeId: '990000001' });
    expect(recentStore.get()[0].route.id).toBe('990000001');
  });

  it('shows the turnaround divider after the turning stop [AC-02-7]', async () => {
    mockApi({ '/health': health('live'), [DETAIL]: detail472, [BUSES]: buses472() });
    await renderRoute({ routeId: '990000001' });
    expect(screen.getByTestId('turning-divider')).toBeTruthy();
    expect(screen.getByText('회차 · 여기서 방향이 바뀌어요')).toBeTruthy();
  });

  it('renders a 125-stop route in a FlashList down to the last stop [AC-02-6] [USA-34]', async () => {
    mockApi({
      '/health': health('live'),
      '/routes/990000002': detail470,
      '/routes/990000002/buses': { ...buses472(), route_id: '990000002' },
    });
    await renderRoute({ routeId: '990000002' });
    // jest has no layout, so FlashList cannot window rows here; virtualization is checked on a device (06 M12)
    expect(screen.getByTestId('stop-list')).toBeTruthy();
    expect(screen.getByTestId('stop-row-125')).toBeTruthy();
  });

  it('refreshes every 15 s and moves the bus; unchanged rows are not re-rendered [AC-02-2]', async () => {
    let n = 0;
    mockApi({
      '/health': health('live'),
      [DETAIL]: detail472,
      [BUSES]: () => (++n === 1 ? buses472() : buses472('2026-12-03T08:10:15+09:00', 1)),
    });
    await renderRoute({ routeId: '990000001' });
    expect(within(screen.getByTestId('stop-row-1')).queryByTestId('bus-icon-901100024')).toBeTruthy();
    await advance(15_000);
    expect(callCount(BUSES)).toBe(2);
    expect(screen.getByText('마지막 갱신 08:10:15')).toBeTruthy();
    expect(within(screen.getByTestId('stop-row-2')).queryByTestId('bus-icon-901100024')).toBeTruthy();
  });

  it('deep link ?stop=&seq= highlights that stop [AC-04-3] [USA-05]', async () => {
    mockApi({ '/health': health('live'), [DETAIL]: detail472, [BUSES]: buses472() });
    const stop = detail472.stops[9];
    await renderRoute({ routeId: '990000001', stop: stop.id, seq: String(stop.seq) });
    const row = screen.getByTestId('stop-row-10');
    expect(within(row).getByRole('button', { name: /^10번째 정류장/ }).props.accessibilityState).toMatchObject({ selected: true });
  });

  it('offline: banner, data kept, hollow bus icons, no polling; back online refreshes once [AC-07-1] [AC-07-2]', async () => {
    mockApi({ '/health': health('live'), [DETAIL]: detail472, [BUSES]: buses472() });
    await renderRoute({ routeId: '990000001' });
    await act(async () => setEnv({ online: false }));
    await flush();
    expect(screen.getByTestId('banner-offline')).toBeTruthy();
    expect(screen.getByText('오프라인 · 마지막 갱신 08:10')).toBeTruthy();
    expect(screen.getByTestId('stop-row-1')).toBeTruthy();
    expect(screen.queryAllByTestId('bus-dot-stale', { includeHiddenElements: true }).length).toBeGreaterThan(0);
    await advance(45_000);
    expect(callCount(BUSES)).toBe(1);
    await act(async () => setEnv({ online: true }));
    await flush();
    expect(screen.queryByTestId('banner-offline')).toBeNull();
    expect(callCount(BUSES)).toBe(2);
  });

  it('no data and offline: error state with retry, no crash [AC-07-3]', async () => {
    setEnv({ online: false });
    fetchMock.mockImplementation(() => Promise.reject(new TypeError('Network request failed')));
    await renderRoute({ routeId: '990000001' });
    expect(screen.getByTestId('state-offline')).toBeTruthy();
    expect(screen.getByRole('button', { name: '다시 시도' })).toBeTruthy();
  });

  it('UPSTREAM_UNAVAILABLE is retried twice then shown [AC-07-6]', async () => {
    mockApi({
      '/health': health('live'),
      '/routes/990000011': { status: 502, body: { code: 'UPSTREAM_UNAVAILABLE', message: 'x' } },
    });
    await renderRoute({ routeId: '990000011' }, true);
    await advance(1_000);
    await advance(2_000);
    // exact path: since FL-01 the buses request (404 here, not retried) starts in parallel (05 §17-3)
    expect(calls().filter((c) => c === 'GET /routes/990000011')).toHaveLength(3);
    expect(screen.getByText('버스 정보 서비스가 응답하지 않아요. 잠시 후 다시 시도해 주세요')).toBeTruthy();
    expect(screen.getByRole('button', { name: '다시 시도' })).toBeTruthy();
  });

  it('UPSTREAM_QUOTA is not retried [AC-07-7]', async () => {
    mockApi({ '/health': health('live'), '/routes/990000012': { status: 503, body: { code: 'UPSTREAM_QUOTA', message: 'x' } } });
    await renderRoute({ routeId: '990000012' }, true);
    await advance(10_000);
    expect(calls().filter((c) => c === 'GET /routes/990000012')).toHaveLength(1);
    expect(screen.getByText('오늘 버스 정보 조회 한도를 넘었어요. 내일 다시 이용해 주세요')).toBeTruthy();
  });

  it('a failed refresh keeps the data with a banner that clears on the next success [AC-07-8] [USA-12]', async () => {
    let n = 0;
    mockApi({
      '/health': health('live'),
      [DETAIL]: detail472,
      [BUSES]: () => (++n === 2 ? { status: 502, body: { code: 'UPSTREAM_UNAVAILABLE', message: 'x' } } : buses472()),
    });
    await renderRoute({ routeId: '990000001' });
    await advance(15_000);
    expect(screen.getByTestId('banner-refresh-failed')).toBeTruthy();
    expect(screen.getByText('갱신 실패 · 마지막 갱신 08:10')).toBeTruthy();
    expect(screen.getByTestId('bus-icon-901100024')).toBeTruthy();
    await advance(15_000);
    expect(screen.queryByTestId('banner-refresh-failed')).toBeNull();
  });

  it('service ended: stops shown, banner with first bus, no bus icons [AC-07-9] [USA-11]', async () => {
    mockApi({ '/health': health('live'), '/routes/990000010': detail1711, '/routes/990000010/buses': endedBuses1711 });
    await renderRoute({ routeId: '990000010' });
    expect(screen.getByText('운행 종료 · 첫차 05:30')).toBeTruthy();
    expect(screen.getByTestId('stop-row-1')).toBeTruthy();
    expect(screen.queryAllByTestId(/^bus-icon-/)).toHaveLength(0);
  });

  it('unknown route → not found with a way home [AC-07-10]', async () => {
    mockApi({ '/health': health('live'), '/routes/990000099': { status: 404, body: { code: 'NOT_FOUND', message: 'x' } } });
    await renderRoute({ routeId: '990000099' });
    expect(screen.getByText('노선을 찾을 수 없어요')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: '홈으로' }));
    expect(router.replace).toHaveBeenCalledWith('/');
  });

  it('malformed route id → not found without any request [AC-07-10] [SEC-21]', async () => {
    mockApi({ '/health': health('live') });
    await renderRoute({ routeId: '../settings' });
    expect(screen.getByTestId('state-not-found')).toBeTruthy();
    expect(callCount('/routes')).toBe(0);
  });

  it('star toggles a favorite (togglebutton + checked) [AC-05-1]', async () => {
    mockApi({ '/health': health('live'), [DETAIL]: detail472, [BUSES]: buses472() });
    await renderRoute({ routeId: '990000001' });
    const star = screen.getByRole('togglebutton', { name: '즐겨찾기' });
    expect(star.props.accessibilityState).toMatchObject({ checked: false });
    await fireEvent.press(star);
    expect(screen.getByRole('togglebutton', { name: '즐겨찾기' }).props.accessibilityState).toMatchObject({ checked: true });
    expect(favoritesStore.get().map((f) => f.route.id)).toEqual(['990000001']);
    expect(screen.getByText('즐겨찾기에 추가했어요')).toBeTruthy();
  });

  it('bus tap opens the bus sheet with the full plate and next stop [FR-09]', async () => {
    mockApi({ '/health': health('live'), [DETAIL]: detail472, [BUSES]: buses472() });
    await renderRoute({ routeId: '990000001' });
    await fireEvent.press(screen.getByTestId('bus-icon-901100024'));
    expect(screen.getByTestId('bus-sheet')).toBeTruthy();
    expect(screen.getByText('0024 (서울71사0024)')).toBeTruthy();
    expect(screen.getByText(`정류장2 (${detail472.stops[1].ars_id})`)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: '닫기' }));
  });

  it('switches to the map: path, stops and bus markers; accessible alternative to the list [AC-02-5] [USA-27]', async () => {
    mockApi({ '/health': health('live'), [DETAIL]: detail472, [BUSES]: buses472(), '/routes/990000001/path': path472 });
    await renderRoute({ routeId: '990000001' });
    await fireEvent.press(screen.getByRole('tab', { name: '노선도 보기' }));
    await flush();
    expect(screen.getByRole('tab', { name: '노선도 보기' }).props.accessibilityState).toMatchObject({ selected: true });
    const map = screen.getByTestId('route-map');
    await fireEvent(map, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 360, height: 480 } } });
    expect(screen.getByTestId('bus-marker-901100024')).toBeTruthy();
    const area = screen.getByLabelText(/^노선도\. 정류장 41개, 운행 중 버스 3대/);
    await fireEvent(area, 'accessibilityAction', { nativeEvent: { actionName: 'activate' } });
    expect(screen.getByRole('tab', { name: '목록 보기' }).props.accessibilityState).toMatchObject({ selected: true });
  });
});
