import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, screen } from '@testing-library/react-native';

import i18n from '@/i18n';
import type { StopBoard } from '@/api/types';
import { alertsStore } from '@/features/alerts/alerts-store';
import * as notifications from '@/features/alerts/notifications';
import { favoriteStopsStore } from '@/features/favorites/favorite-stops-store';
import { recentStopsStore } from '@/features/favorites/recent-stops-store';
import { searchTabStore } from '@/features/search/search-tab-store';
import { StopBoardScreen } from '@/features/stop-board/stop-board-screen';
import { clock } from '@/lib/clock';
import { resetDeviceIdCache } from '@/lib/device-id';
import { callCount, calls, fetchMock, installFetchMock, mockApi } from '@/test-utils/api-mock';
import { resetEnv, setEnv } from '@/test-utils/env';
import { router } from '@/test-utils/expo-router-mock';
import { alert, FETCHED_AT, health } from '@/test-utils/fixtures';
import { renderWithProviders } from '@/test-utils/render';
import {
  arrival,
  board90001,
  board90022,
  board90247Morning,
  board90247Night,
  board90900,
  boardRow,
  route6001,
  stop90001,
} from '@/test-utils/stop-fixtures';

jest.mock('expo-router', () => require('@/test-utils/expo-router-mock'));

installFetchMock();

const n = jest.mocked(notifications);
const NOW = Date.parse('2026-12-03T08:10:00+09:00');
const BOARD = '/stops/991000001/arrivals';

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

async function renderBoard(params: { stopId?: string; ars?: string } = { stopId: '991000001', ars: '90001' }) {
  const result = await renderWithProviders(<StopBoardScreen params={params} />);
  await flush();
  return result;
}

/** Route keys of the rendered rows, top to bottom. */
const rowOrder = () => screen.getAllByTestId(/^board-row-\d+-\d+$/).map((el) => el.props.testID as string);

let serverAlerts: ReturnType<typeof alert>[] = [];

beforeEach(async () => {
  jest.useFakeTimers();
  jest.spyOn(clock, 'now').mockReturnValue(NOW);
  resetEnv();
  resetDeviceIdCache();
  await i18n.changeLanguage('ko');
  await AsyncStorage.clear();
  alertsStore.reset();
  favoriteStopsStore.reset();
  recentStopsStore.reset();
  searchTabStore.reset();
  jest.clearAllMocks();
  n.getPermissionStatus.mockResolvedValue('granted');
  serverAlerts = [];
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  fetchMock.mockReset();
});

describe('S08 stop arrivals board', () => {
  it('shows stop info and one row per route with arrivals; records the recent stop [AC-08-8] [AC-08-23]', async () => {
    mockApi({ '/health': health('dummy'), [BOARD]: board90001() });
    await renderBoard();
    expect(screen.getByText('서울역버스환승센터')).toBeTruthy();
    expect(screen.getByText('정류장 번호 90001 · 남대문로교회 방면')).toBeTruthy();
    expect(screen.getByTestId('board-header').props.accessibilityLabel).toBe(
      '서울역버스환승센터, 정류장 번호 9 0 0 0 1, 남대문로교회 방면',
    );
    expect(rowOrder()).toEqual(['board-row-990000005-1', 'board-row-990000002-42', 'board-row-990000008-9', 'board-row-990000006-11']);
    expect(screen.getAllByText('05')).toHaveLength(1); // circular 05 appears once
    expect(screen.getByText('곧 도착')).toBeTruthy();
    expect(screen.getByText('다음 8분 후 · 1정거장 전')).toBeTruthy();
    expect(screen.getByText('6분 후')).toBeTruthy();
    expect(screen.getByText('노선 번호순')).toBeTruthy();
    expect(screen.getByText('마지막 갱신 08:10:00')).toBeTruthy();
    expect(screen.getByTestId('demo-badge')).toBeTruthy();
    expect(screen.queryByText(/__SERVER_MSG__/)).toBeNull();
    expect(callCount(`${BOARD}?ars_id=90001`)).toBe(1);
    expect(recentStopsStore.get()[0].stop.id).toBe('991000001');
    expect(searchTabStore.get()).toBe('stops');
  });

  it('polls exactly one board request per 15 s, whatever the number of routes [AC-08-9] [NFR-19]', async () => {
    let n15 = 0;
    mockApi({
      '/health': health('live'),
      [BOARD]: () => board90001(n15++ === 0 ? FETCHED_AT : '2026-12-03T08:10:15+09:00', n15 * -10),
    });
    await renderBoard();
    expect(callCount(BOARD)).toBe(1);
    await advance(15_000);
    expect(callCount(BOARD)).toBe(2);
    expect(screen.getByText('마지막 갱신 08:10:15')).toBeTruthy();
    expect(calls().filter((c) => c.includes('/routes/'))).toHaveLength(0);
    expect(callCount('/alerts')).toBe(0); // no alert at this stop → no alert sync (A25)
  });

  it('no requests while in the background or on another screen; one at once on return [AC-08-10] [NFR-01]', async () => {
    mockApi({ '/health': health('live'), [BOARD]: board90001() });
    await renderBoard();
    expect(callCount(BOARD)).toBe(1);
    await act(async () => setEnv({ screenActive: false }));
    await advance(60_000);
    expect(callCount(BOARD)).toBe(1);
    await act(async () => setEnv({ screenActive: true }));
    await flush();
    expect(callCount(BOARD)).toBe(2);
  });

  it('row order stays the same when arrival order changes [AC-08-11]', async () => {
    let first = true;
    mockApi({
      '/health': health('live'),
      [BOARD]: () => {
        const b = board90001();
        if (!first) {
          b.rows[0] = { ...b.rows[0], first: arrival(900, 8) };
          b.rows[3] = { ...b.rows[3], first: arrival(30, 0) };
        }
        first = false;
        return b;
      },
    });
    await renderBoard();
    const before = rowOrder();
    await advance(15_000);
    expect(rowOrder()).toEqual(before);
    expect(screen.getByText('15분 후')).toBeTruthy();
  });

  it('mixed states: running first, then "not running" group with first-bus times, bells disabled [AC-08-12] [EX-16]', async () => {
    mockApi({ '/health': health('live'), '/stops/991000247/arrivals': board90247Morning() });
    await renderBoard({ stopId: '991000247' });
    expect(rowOrder()).toEqual(['board-row-990000005-20', 'board-row-990000010-13', 'board-row-990000009-21']);
    expect(screen.getByTestId('board-group-notRunning')).toBeTruthy();
    expect(screen.getByText('운행 종료 · 첫차 04:30')).toBeTruthy();
    expect(screen.getByText('운행 전 · 23:30 운행 시작')).toBeTruthy();
    const bell = screen.getByTestId('board-alert-990000010-13');
    expect(bell.props.accessibilityState).toMatchObject({ disabled: true });
    expect(bell.props.accessibilityLabel).toBe('1711번 도착 알림 받기');
    expect(bell.props.accessibilityHint).toBe('운행이 끝나 알림을 설정할 수 없어요');
    expect(screen.getByTestId('board-alert-990000005-20').props.accessibilityState).toMatchObject({ disabled: false });
    expect(screen.queryByTestId('banner-none-running')).toBeNull();
  });

  it('23:33 at 종로3가: last bus arriving soon, night route with two buses, suspended route [FR-32]', async () => {
    jest.spyOn(clock, 'now').mockReturnValue(Date.parse('2026-12-03T23:33:00+09:00'));
    mockApi({ '/health': health('dummy'), '/stops/991000247/arrivals': board90247Night() });
    await renderBoard({ stopId: '991000247' });
    expect(screen.getByText('막차')).toBeTruthy();
    expect(screen.getByText('다음 버스 없음')).toBeTruthy();
    expect(screen.getByText('33분 후')).toBeTruthy();
    expect(screen.getByText('운행 종료 · 첫차 04:30')).toBeTruthy();
    expect(screen.getByTestId('board-row-990000005-20').props.accessibilityLabel).toBe(
      '05번 순환, 남대문시장 방면, 곧 도착, 막차, 다음 버스 없음',
    );
  });

  it('every route not running: banner + first-bus times, still polling [AC-08-13]', async () => {
    const b = board90247Morning();
    mockApi({ '/health': health('live'), '/stops/991000247/arrivals': { ...b, rows: b.rows.slice(1) } });
    await renderBoard({ stopId: '991000247' });
    expect(screen.getByTestId('banner-none-running').props.accessibilityLiveRegion).toBe('polite');
    expect(screen.getByText('지금 운행 중인 버스가 없어요')).toBeTruthy();
    expect(screen.queryByTestId('board-group-notRunning')).toBeNull();
    await advance(15_000);
    expect(callCount('/stops/991000247/arrivals')).toBe(2);
  });

  it('stop without routes: empty message, no polling [AC-08-14] [EX-17]', async () => {
    mockApi({ '/health': health('live'), '/stops/991000900/arrivals': board90900 });
    await renderBoard({ stopId: '991000900' });
    expect(screen.getByText('이 정류장에 서는 노선 정보가 없어요')).toBeTruthy();
    expect(screen.getByTestId('favorite-stop-toggle')).toBeTruthy();
    await advance(45_000);
    expect(callCount('/stops/991000900/arrivals')).toBe(1);
  });

  it('one route failing: only that row shows the error, no banner [AC-08-15] [EX-18]', async () => {
    mockApi({ '/health': health('dummy'), '/stops/991000022/arrivals': board90022() });
    await renderBoard({ stopId: '991000022' });
    expect(screen.getAllByText('정보를 불러오지 못했어요')).toHaveLength(1);
    expect(screen.getByTestId('board-group-error')).toBeTruthy();
    expect(screen.getByText('3분 후')).toBeTruthy();
    expect(screen.queryByTestId('banner-refresh-failed')).toBeNull();
    expect(screen.queryByTestId('state-error')).toBeNull();
    expect(screen.getByTestId('board-alert-990000011-1').props.accessibilityHint).toBe('정보를 불러오지 못해 알림을 설정할 수 없어요');
    await fireEvent.press(screen.getByTestId('board-row-990000011-1'));
    expect(router.push).toHaveBeenCalledWith('/routes/990000011?stop=991000022&seq=1');
  });

  it('whole board fails after data: last data kept with "refresh failed" [AC-08-16] [EX-19]', async () => {
    let ok = true;
    mockApi({
      '/health': health('live'),
      [BOARD]: () => (ok ? board90001() : { status: 502, body: { code: 'UPSTREAM_UNAVAILABLE', message: 'x' } }),
    });
    await renderBoard();
    ok = false;
    await advance(15_000);
    expect(screen.getByTestId('banner-refresh-failed')).toBeTruthy();
    expect(screen.getByText('곧 도착')).toBeTruthy();
    expect(screen.getAllByTestId('stale-badge').length).toBeGreaterThan(0);
  });

  it.each([
    ['991000998', 502, 'UPSTREAM_UNAVAILABLE', '버스 정보 서비스가 응답하지 않아요. 잠시 후 다시 시도해 주세요'],
    ['991000999', 503, 'UPSTREAM_QUOTA', '오늘 버스 정보 조회 한도를 넘었어요. 내일 다시 이용해 주세요'],
  ])('whole board fails with no data (%s): error state + retry [AC-08-16]', async (stopId, status, code, text) => {
    mockApi({ '/health': health('dummy'), [`/stops/${stopId}/arrivals`]: { status, body: { code, message: 'server text' } } });
    await renderBoard({ stopId });
    expect(screen.getByTestId('state-error')).toBeTruthy();
    expect(screen.getByText(text)).toBeTruthy();
    expect(screen.queryByText('server text')).toBeNull();
    await fireEvent.press(screen.getByTestId('retry-button'));
    await flush();
    expect(callCount(`/stops/${stopId}/arrivals`)).toBe(2);
  });

  it('offline: banner, last values outdated, polling stops, bells disabled; one request on return [AC-08-21] [EX-20]', async () => {
    mockApi({ '/health': health('live'), [BOARD]: board90001() });
    await renderBoard();
    await act(async () => setEnv({ online: false }));
    await flush();
    expect(screen.getByTestId('banner-offline')).toBeTruthy();
    expect(screen.getAllByTestId('stale-badge').length).toBe(4);
    const bell = screen.getByTestId('board-alert-990000008-9');
    expect(bell.props.accessibilityState).toMatchObject({ disabled: true });
    expect(bell.props.accessibilityHint).toBe('연결 후 설정할 수 있어요');
    await advance(45_000);
    expect(callCount(BOARD)).toBe(1);
    await act(async () => setEnv({ online: true }));
    await flush();
    expect(callCount(BOARD)).toBe(2);
  });

  it('offline with no data: offline state with retry', async () => {
    setEnv({ online: false });
    mockApi({ '/health': health('live'), [BOARD]: board90001() });
    await renderBoard();
    expect(screen.getByTestId('state-offline')).toBeTruthy();
    expect(callCount(BOARD)).toBe(0);
  });

  it('row tap opens S02 at this stop [AC-08-17] [FR-36]', async () => {
    mockApi({ '/health': health('live'), [BOARD]: board90001() });
    await renderBoard();
    await fireEvent.press(screen.getByTestId('board-row-990000005-1'));
    expect(router.push).toHaveBeenCalledWith('/routes/990000005?stop=991000001&seq=1');
  });

  it('bell → sheet with route context → 3 min alert registered for that route/stop/seq [AC-08-18] [AC-08-26]', async () => {
    const created = alert({
      route_id: route6001.id,
      route_name: '6001',
      stop_id: '991000001',
      stop_seq: 9,
      stop_name: '서울역버스환승센터',
      ars_id: '90001',
      last_eta_seconds: 600,
    });
    mockApi({
      '/health': health('dummy'),
      [BOARD]: () => {
        const b = board90001();
        b.rows[2] = { ...b.rows[2], first: arrival(600, 5) };
        return b;
      },
      'POST /alerts': () => {
        serverAlerts = [created];
        return { status: 201, body: created };
      },
      'GET /alerts': () => ({ device_id_hint: 'x', fetched_at: FETCHED_AT, alerts: serverAlerts }),
    });
    await renderBoard();
    const bell = screen.getByTestId('board-alert-990000008-9');
    expect(bell.props.accessibilityLabel).toBe('6001번 도착 알림 받기');
    await fireEvent.press(bell);
    expect(screen.getByTestId('alert-sheet')).toBeTruthy();
    expect(screen.getByTestId('alert-sheet-context').props.accessibilityLabel).toBe(
      '6001번 공항, 동대문역사문화공원 방면, 서울역버스환승센터 · 정류장 번호 90001',
    );
    expect(screen.getByRole('header', { name: '6001번 도착 알림, 몇 분 전에 알릴까요?' })).toBeTruthy();
    await fireEvent.press(screen.getByTestId('alert-submit'));
    await flush();
    const post = fetchMock.mock.calls.find(([, init]) => (init as RequestInit | undefined)?.method === 'POST');
    expect(JSON.parse((post![1] as RequestInit).body as string)).toMatchObject({
      route_id: route6001.id,
      stop_id: '991000001',
      stop_seq: 9,
      minutes_before: 3,
    });
    expect(screen.queryByTestId('alert-sheet')).toBeNull();
    expect(screen.getByText('알림 켜짐 · 3분 전')).toBeTruthy();
    expect(screen.getByTestId('board-alert-990000008-9').props.accessibilityLabel).toBe('6001번 알림 켜짐, 3분 전');
    expect(alertsStore.get()).toHaveLength(1);
    // this stop now has an active alert → the alert list joins the 15 s refresh (A25)
    await advance(15_000);
    expect(callCount('GET /alerts?')).toBeGreaterThanOrEqual(1);
  });

  it('bell of a row with an alert → "Alert on" sheet → Turn off removes it [AC-08-19]', async () => {
    const existing = alert({ route_id: route6001.id, route_name: '6001', stop_id: '991000001', stop_seq: 9 });
    alertsStore.reset([{ alert: existing, notificationId: 'n1', scheduledFor: null, notified: false, syncedAt: FETCHED_AT }]);
    serverAlerts = [existing];
    mockApi({
      '/health': health('dummy'),
      [BOARD]: board90001(),
      [`DELETE /alerts/${existing.id}`]: { status: 204 },
      'GET /alerts': () => ({ device_id_hint: 'x', fetched_at: FETCHED_AT, alerts: serverAlerts }),
    });
    await renderBoard();
    expect(screen.getByTestId('board-row-alert-on-990000008-9')).toBeTruthy();
    expect(screen.getByTestId('board-row-990000008-9').props.accessibilityLabel).toMatch(/, 도착 알림 켜짐 3분 전$/);
    await fireEvent.press(screen.getByTestId('board-alert-990000008-9'));
    expect(screen.queryByTestId('alert-submit')).toBeNull(); // one tap never turns it off
    expect(screen.getAllByText('알림 켜짐 · 3분 전')).toHaveLength(2); // row + sheet
    expect(screen.getByTestId('alert-sheet-dismiss')).toBeTruthy();
    serverAlerts = [];
    await fireEvent.press(screen.getByTestId('alert-sheet-cancel'));
    await flush();
    expect(callCount(`DELETE /alerts/${existing.id}`)).toBe(1);
    expect(screen.queryByTestId('board-row-alert-on-990000008-9')).toBeNull();
    expect(alertsStore.get()).toHaveLength(0);
  });

  it('first bus in 2 min + 3 min alert → refused with "already arriving" [AC-08-20]', async () => {
    mockApi({
      '/health': health('dummy'),
      [BOARD]: () => {
        const b = board90001();
        b.rows[2] = { ...b.rows[2], first: arrival(130, 1) };
        return b;
      },
      'POST /alerts': { status: 409, body: { code: 'ALERT_TOO_SOON', message: 'x' } },
    });
    await renderBoard();
    await fireEvent.press(screen.getByTestId('board-alert-990000008-9'));
    await fireEvent.press(screen.getByTestId('alert-submit'));
    await flush();
    expect(screen.getByText('이미 2분 후 도착 예정이라 알림을 설정하지 않았어요')).toBeTruthy();
    expect(alertsStore.get()).toHaveLength(0);
  });

  it('invalid deep link → not found without a request; unknown stop → not found and favorite gone [AC-08-24] [AC-09-8]', async () => {
    mockApi({ '/health': health('live'), '/stops/991999999/arrivals': { status: 404, body: { code: 'NOT_FOUND', message: 'stop not found' } } });
    const first = await renderBoard({ stopId: 'abc' });
    expect(screen.getByText('정류장을 찾을 수 없어요')).toBeTruthy();
    expect(callCount('/stops/')).toBe(0);
    expect(screen.queryByTestId('favorite-stop-toggle')).toBeNull();
    await fireEvent.press(screen.getByTestId('go-home-button'));
    expect(router.replace).toHaveBeenCalledWith('/');
    await first.unmount();

    favoriteStopsStore.reset([{ stop: { ...stop90001, id: '991999999' }, addedAt: FETCHED_AT, stale: false }]);
    await renderBoard({ stopId: '991999999' });
    expect(screen.getByTestId('state-not-found')).toBeTruthy();
    expect(favoriteStopsStore.get()[0].stale).toBe(true);
    expect(recentStopsStore.get()).toHaveLength(0);
  });

  it('star adds and removes the favorite stop with a snackbar [AC-09-1]', async () => {
    mockApi({ '/health': health('live'), [BOARD]: board90001() });
    await renderBoard();
    const star = screen.getByRole('togglebutton', { name: '즐겨찾는 정류장' });
    expect(star.props.accessibilityState).toMatchObject({ checked: false });
    await fireEvent.press(star);
    expect(screen.getByText('즐겨찾는 정류장에 추가했어요')).toBeTruthy();
    expect(favoriteStopsStore.get()[0].stop).toMatchObject({ id: '991000001', ars_id: '90001', direction: '남대문로교회' });
    expect(screen.getByRole('togglebutton', { name: '즐겨찾는 정류장' }).props.accessibilityState).toMatchObject({ checked: true });
    await fireEvent.press(screen.getByRole('togglebutton', { name: '즐겨찾는 정류장' }));
    expect(favoriteStopsStore.get()).toHaveLength(0);
  });

  it('20 favorite stops: the 21st is refused with the limit message [AC-09-4]', async () => {
    favoriteStopsStore.reset(
      Array.from({ length: 20 }, (_, i) => ({ stop: { ...stop90001, id: String(991000500 + i) }, addedAt: FETCHED_AT, stale: false })),
    );
    mockApi({ '/health': health('live'), [BOARD]: board90001() });
    await renderBoard();
    await fireEvent.press(screen.getByTestId('favorite-stop-toggle'));
    expect(screen.getByText('즐겨찾는 정류장은 20개까지예요')).toBeTruthy();
    expect(favoriteStopsStore.get()).toHaveLength(20);
  });

  it('known snapshot: shown while loading and its stop number sent as ars_id (no link hint) [FE-13]', async () => {
    favoriteStopsStore.reset([{ stop: stop90001, addedAt: FETCHED_AT, stale: false }]);
    let resolve: (b: StopBoard) => void = () => undefined;
    mockApi({ '/health': health('live'), [BOARD]: () => new Promise<StopBoard>((r) => (resolve = r)) });
    await renderBoard({ stopId: '991000001' });
    expect(screen.getByText('정류장 번호 90001 · 남대문로교회 방면')).toBeTruthy();
    expect(screen.getByTestId('state-loading')).toBeTruthy();
    expect(callCount(`${BOARD}?ars_id=90001`)).toBe(1);
    await act(async () => resolve(board90001()));
    await flush();
    expect(screen.getByText('곧 도착')).toBeTruthy();
  });

  it('English wording, Korean names with the stop number [AC-08-25]', async () => {
    await i18n.changeLanguage('en');
    mockApi({ '/health': health('live'), [BOARD]: board90001() });
    await renderBoard();
    expect(screen.getByText('Stop no. 90001 · toward 남대문로교회')).toBeTruthy();
    expect(screen.getByText('Arriving soon')).toBeTruthy();
    expect(screen.getByText('By route number')).toBeTruthy();
    expect(screen.getByTestId('board-alert-990000002-42').props.accessibilityLabel).toBe('Get arrival alert for bus 470');
  });

  it('rows never carry a live region (no announcements every 15 s) [03 §10-5]', async () => {
    mockApi({ '/health': health('live'), [BOARD]: board90001() });
    await renderBoard();
    for (const id of rowOrder()) expect(screen.getByTestId(id).props.accessibilityLiveRegion).toBeUndefined();
    expect(screen.getByTestId('last-updated').props.accessibilityLiveRegion).toBeUndefined();
  });

  it('a row without arrivals while running says no bus is coming', async () => {
    const b = board90001();
    b.rows[1] = boardRow(b.rows[1].route, 42, { direction: '경복궁', first: null, second: null });
    mockApi({ '/health': health('live'), [BOARD]: b });
    await renderBoard();
    expect(screen.getByText('운행 중인 버스가 없어요')).toBeTruthy();
    expect(screen.getByTestId('board-alert-990000002-42').props.accessibilityHint).toBe('다가오는 버스가 없어 알림을 설정할 수 없어요');
  });
});
