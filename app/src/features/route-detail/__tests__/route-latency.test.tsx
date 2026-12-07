/**
 * Latency P1 on S02 (05 §17): FL-01 detail + buses in parallel, FL-02 header from a known summary.
 * Delays are injected with fake timers; times are measured from render (11 §1-1 method).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, screen, within } from '@testing-library/react-native';

import i18n from '@/i18n';
import { queryKeys } from '@/api/query-keys';
import { POLL_INTERVAL_MS } from '@/constants/config';
import { alertsStore } from '@/features/alerts/alerts-store';
import { favoritesStore } from '@/features/favorites/favorites-store';
import { recentStore } from '@/features/favorites/recent-store';
import { RouteDetailScreen } from '@/features/route-detail/route-detail-screen';
import { calls, fetchMock, installFetchMock, mockApi } from '@/test-utils/api-mock';
import { resetEnv } from '@/test-utils/env';
import { alert, buses472, detail472, FETCHED_AT, health, route472 } from '@/test-utils/fixtures';
import { renderWithProviders, testQueryClient } from '@/test-utils/render';
import { board90001, boardRow } from '@/test-utils/stop-fixtures';

jest.mock('expo-router', () => require('@/test-utils/expo-router-mock'));

installFetchMock();

const DETAIL = 'GET /routes/990000001';
const BUSES = 'GET /routes/990000001/buses';
const TERMINALS = '개포동차고지 ↔ 신촌역';

let t0 = 0;
let starts: Record<string, number[]> = {};

/** Handler that resolves after `ms` of fake time and records when the request started. */
function after(ms: number, value: unknown, name: string) {
  return () => {
    (starts[name] ??= []).push(Date.now() - t0);
    return new Promise((resolve) => setTimeout(() => resolve(value), ms));
  };
}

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

async function renderRoute(client = testQueryClient()) {
  t0 = Date.now();
  const result = await renderWithProviders(<RouteDetailScreen params={{ routeId: '990000001' }} />, client);
  return result;
}

const exact = (path: string) => calls().filter((c) => c === path).length;

beforeEach(async () => {
  jest.useFakeTimers();
  resetEnv();
  starts = {};
  await i18n.changeLanguage('ko');
  await AsyncStorage.clear();
  favoritesStore.reset();
  recentStore.reset();
  alertsStore.reset();
});
afterEach(() => {
  jest.useRealTimers();
  fetchMock.mockReset();
});

describe('S02 FL-01 parallel requests', () => {
  it('FL-01: cold — detail 4,000 ms and buses 800 ms both start at 0 ms; first bus at 4,000 ms (was 4,800)', async () => {
    mockApi({
      '/health': health('live'),
      '/routes/990000001': after(4_000, detail472, 'detail'),
      '/routes/990000001/buses': after(800, buses472(), 'buses'),
    });
    await renderRoute();
    await flush();
    expect(starts).toEqual({ detail: [0], buses: [0] });
    await advance(3_999);
    expect(screen.queryByTestId('bus-icon-901100024')).toBeNull();
    await advance(1);
    expect(screen.getByTestId('bus-icon-901100024')).toBeTruthy();
    expect(Date.now() - t0).toBe(4_000);
  });

  it('FL-01: warm — detail 600 ms, buses 400 ms → stops and buses together at 600 ms (was 1,000)', async () => {
    mockApi({
      '/health': health('live'),
      '/routes/990000001': after(600, detail472, 'detail'),
      '/routes/990000001/buses': after(400, buses472(), 'buses'),
    });
    await renderRoute();
    await advance(599);
    expect(screen.queryByTestId('stop-row-1')).toBeNull();
    await advance(1);
    expect(screen.getByTestId('stop-row-1')).toBeTruthy();
    expect(within(screen.getByTestId('stop-row-1')).getByTestId('bus-icon-901100024')).toBeTruthy();
    expect(starts.buses).toEqual([0]);
  });

  it('FL-01: buses that arrive first are held — no bus, no update time until the detail is there', async () => {
    mockApi({
      '/health': health('live'),
      '/routes/990000001': after(2_000, detail472, 'detail'),
      '/routes/990000001/buses': after(100, buses472(), 'buses'),
    });
    await renderRoute();
    await advance(500);
    expect(screen.queryAllByTestId(/^bus-icon-/)).toHaveLength(0);
    expect(screen.queryByTestId('last-updated')).toBeNull();
    expect(screen.getByTestId('state-loading')).toBeTruthy();
    await advance(1_500);
    expect(screen.getByText('마지막 갱신 08:10:00')).toBeTruthy();
    expect(screen.getByTestId('bus-icon-901100024')).toBeTruthy();
  });

  it('FL-01: polling rule unchanged — buses every 15 s while active, one detail request', async () => {
    mockApi({ '/health': health('live'), '/routes/990000001': detail472, '/routes/990000001/buses': () => buses472() });
    await renderRoute();
    await flush();
    expect(exact(BUSES)).toBe(1);
    await advance(POLL_INTERVAL_MS);
    expect(exact(BUSES)).toBe(2);
    await advance(POLL_INTERVAL_MS);
    expect(exact(BUSES)).toBe(3);
    expect(exact(DETAIL)).toBe(1);
  });

  it('FL-01: detail 404 while buses succeed first → not found, buses not shown and polling stops', async () => {
    mockApi({
      '/health': health('live'),
      '/routes/990000001': after(1_000, { status: 404, body: { code: 'NOT_FOUND', message: 'x' } }, 'detail'),
      '/routes/990000001/buses': after(100, buses472(), 'buses'),
    });
    favoritesStore.reset([{ route: route472, addedAt: FETCHED_AT, stale: false }]);
    await renderRoute();
    await advance(1_000);
    expect(screen.getByText('노선을 찾을 수 없어요')).toBeTruthy();
    expect(screen.queryByTestId('route-header')).toBeNull();
    expect(screen.queryAllByTestId(/^bus-icon-/)).toHaveLength(0);
    expect(favoritesStore.get()[0].stale).toBe(true);
    await advance(POLL_INTERVAL_MS * 3);
    expect(exact(BUSES)).toBe(1);
  });

  it('FL-01: detail and buses both 404 → not found, one request each (404 is not retried)', async () => {
    mockApi({
      '/health': health('live'),
      '/routes/990000001': { status: 404, body: { code: 'NOT_FOUND', message: 'x' } },
      '/routes/990000001/buses': { status: 404, body: { code: 'NOT_FOUND', message: 'x' } },
    });
    await renderWithProviders(<RouteDetailScreen params={{ routeId: '990000001' }} />, testQueryClient(true));
    await advance(30_000);
    expect(screen.getByTestId('state-not-found')).toBeTruthy();
    expect(exact(DETAIL)).toBe(1);
    expect(exact(BUSES)).toBe(1);
  });

  it('FL-01: detail server error stops bus polling; a successful retry resumes it at once', async () => {
    let fail = true;
    mockApi({
      '/health': health('live'),
      '/routes/990000001': () => (fail ? { status: 503, body: { code: 'UPSTREAM_QUOTA', message: 'x' } } : detail472),
      '/routes/990000001/buses': () => buses472(),
    });
    await renderRoute();
    await flush();
    expect(screen.getByTestId('state-error')).toBeTruthy();
    expect(exact(BUSES)).toBe(1);
    await advance(POLL_INTERVAL_MS * 2);
    expect(exact(BUSES)).toBe(1);
    fail = false;
    await fireEvent.press(screen.getByRole('button', { name: '다시 시도' }));
    await flush();
    expect(screen.getByTestId('stop-row-1')).toBeTruthy();
    expect(exact(BUSES)).toBe(2);
  });

  it('FL-01: no Accept-Encoding header is set by the app (gzip is negotiated by OkHttp)', async () => {
    mockApi({ '/health': health('live'), '/routes/990000001': detail472, '/routes/990000001/buses': buses472() });
    await renderRoute();
    await flush();
    for (const [, init] of fetchMock.mock.calls) {
      const headers = new Headers((init as RequestInit | undefined)?.headers);
      expect(headers.has('accept-encoding')).toBe(false);
    }
  });
});

describe('S02 FL-02 header from a known summary', () => {
  const slowDetail = () => ({
    '/health': health('live'),
    '/routes/990000001': after(2_000, detail472, 'detail'),
    '/routes/990000001/buses': after(400, buses472(), 'buses'),
  });

  it('FL-02: search-result cache → number, badge and terminals at 0 ms, list skeleton below (was 2,000 ms)', async () => {
    const client = testQueryClient();
    client.setQueryData(queryKeys.routeSearch('472'), [route472]);
    mockApi(slowDetail());
    await renderRoute(client);
    const header = screen.getByTestId('route-header');
    expect(within(header).getByText('472')).toBeTruthy();
    expect(within(header).getByText(TERMINALS)).toBeTruthy();
    expect(within(header).getByText('간선', { includeHiddenElements: true })).toBeTruthy();
    expect(within(header).getByText('첫차 04:10 · 막차 23:20 · 배차 10분')).toBeTruthy();
    expect(screen.getByTestId('state-loading')).toBeTruthy();
    expect(screen.queryByTestId('stop-row-1')).toBeNull();
    // segments are visible but disabled until the detail arrives (03 S02 첫 로딩)
    expect(screen.getByRole('tab', { name: '목록 보기' }).props.accessibilityState).toMatchObject({ disabled: true });
    // the star works from the snapshot already
    expect(screen.getByRole('togglebutton', { name: '즐겨찾기' })).toBeTruthy();
    await advance(2_000);
    // same header slot, now from the detail; the list replaces the skeleton
    expect(screen.getAllByTestId('route-header')).toHaveLength(1);
    expect(within(screen.getByTestId('route-header')).getByText(TERMINALS)).toBeTruthy();
    expect(screen.getByTestId('stop-row-1')).toBeTruthy();
    expect(screen.queryByTestId('state-loading')).toBeNull();
    expect(screen.getByRole('tab', { name: '목록 보기' }).props.accessibilityState).toMatchObject({ disabled: false });
  });

  it('FL-02: favorites and recent are sources too (favorite first)', async () => {
    recentStore.reset([{ route: { ...route472, end_stop_name: '옛종점' }, viewedAt: FETCHED_AT }]);
    favoritesStore.reset([{ route: route472, addedAt: FETCHED_AT, stale: false }]);
    mockApi(slowDetail());
    await renderRoute();
    expect(within(screen.getByTestId('route-header')).getByText(TERMINALS)).toBeTruthy();
  });

  it('FL-02: recent alone shows the header at 0 ms', async () => {
    recentStore.reset([{ route: route472, viewedAt: FETCHED_AT }]);
    mockApi(slowDetail());
    await renderRoute();
    expect(within(screen.getByTestId('route-header')).getByText(TERMINALS)).toBeTruthy();
  });

  it('FL-02: a local alert gives the number only — placeholders keep the other lines, no star yet', async () => {
    alertsStore.reset([{ alert: alert(), notificationId: null, scheduledFor: null, notified: false, syncedAt: FETCHED_AT }]);
    mockApi(slowDetail());
    await renderRoute();
    const header = screen.getByTestId('route-header');
    expect(within(header).getByText('472')).toBeTruthy();
    expect(within(header).getByTestId('route-header-pending', { includeHiddenElements: true })).toBeTruthy();
    expect(within(header).queryByText(TERMINALS)).toBeNull();
    expect(screen.queryByRole('togglebutton', { name: '즐겨찾기' })).toBeNull();
    await advance(2_000);
    expect(within(screen.getByTestId('route-header')).getByText(TERMINALS)).toBeTruthy();
    expect(screen.queryByTestId('route-header-pending', { includeHiddenElements: true })).toBeNull();
  });

  it('FL-02: a stop board row (S08 → S02) gives the full summary', async () => {
    const client = testQueryClient();
    const board = board90001();
    client.setQueryData(queryKeys.stopBoard(board.stop.id), { ...board, rows: [...board.rows, boardRow(route472, 10)] });
    mockApi(slowDetail());
    await renderRoute(client);
    const header = screen.getByTestId('route-header');
    expect(within(header).getByText('472')).toBeTruthy();
    expect(within(header).getByText('간선', { includeHiddenElements: true })).toBeTruthy();
    expect(within(header).getByText(TERMINALS)).toBeTruthy();
  });

  it('FL-02: corrupt cached summaries are ignored (falls through to the next valid source)', async () => {
    const client = testQueryClient();
    client.setQueryData(queryKeys.routeSearch('47'), [
      { ...route472, name: '' },
      { id: '990000001', name: 472 },
      null,
    ]);
    client.setQueryData(queryKeys.routeSearch('472'), [route472]);
    mockApi(slowDetail());
    await renderRoute(client);
    expect(within(screen.getByTestId('route-header')).getByText(TERMINALS)).toBeTruthy();
  });

  it('FL-02: only corrupt data → no snapshot, the original full skeleton', async () => {
    const client = testQueryClient();
    client.setQueryData(queryKeys.routeSearch('47'), [{ ...route472, start_stop_name: null }]);
    alertsStore.reset([
      { alert: alert({ route_name: '' }), notificationId: null, scheduledFor: null, notified: false, syncedAt: FETCHED_AT },
    ]);
    mockApi(slowDetail());
    await renderRoute(client);
    expect(screen.queryByTestId('route-header')).toBeNull();
    expect(screen.queryByTestId('segment-list')).toBeNull();
    expect(screen.getByTestId('state-loading')).toBeTruthy();
  });

  it('FL-02: another route in the cache is not used', async () => {
    const client = testQueryClient();
    client.setQueryData(queryKeys.routeSearch('7'), [{ ...route472, id: '990000004', name: '7147' }]);
    mockApi(slowDetail());
    await renderRoute(client);
    expect(screen.queryByTestId('route-header')).toBeNull();
  });

  it('FL-02: waking (3 s) keeps the snapshot header above the waking state', async () => {
    const client = testQueryClient();
    client.setQueryData(queryKeys.routeSearch('472'), [route472]);
    mockApi({ ...slowDetail(), '/routes/990000001': after(8_000, detail472, 'detail') });
    await renderRoute(client);
    await advance(3_000);
    expect(screen.getByTestId('state-waking')).toBeTruthy();
    expect(within(screen.getByTestId('route-header')).getByText(TERMINALS)).toBeTruthy();
  });

  it('FL-02: the snapshot is never written as the recent entry — only a real detail is', async () => {
    const client = testQueryClient();
    client.setQueryData(queryKeys.routeSearch('472'), [route472]);
    mockApi(slowDetail());
    await renderRoute(client);
    await advance(1_000);
    expect(recentStore.get()).toEqual([]);
    await advance(1_000);
    expect(recentStore.get()[0].route.id).toBe('990000001');
  });
});
