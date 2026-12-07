/**
 * Latency P1 on S03 (05 §17): FL-01 detail + arrivals in parallel when the URL has seq, FL-02 stop /
 * route block from known values. Fake timers with injected delays (11 §1-1 method).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, screen, within } from '@testing-library/react-native';

import i18n from '@/i18n';
import { queryKeys } from '@/api/query-keys';
import { POLL_INTERVAL_MS } from '@/constants/config';
import { alertsStore } from '@/features/alerts/alerts-store';
import { favoriteStopsStore } from '@/features/favorites/favorite-stops-store';
import { favoritesStore } from '@/features/favorites/favorites-store';
import { recentStore } from '@/features/favorites/recent-store';
import { StopArrivalsScreen } from '@/features/stop-arrivals/stop-arrivals-screen';
import { calls, fetchMock, installFetchMock, mockApi } from '@/test-utils/api-mock';
import { resetEnv } from '@/test-utils/env';
import { alert, arrivals, detail472, FETCHED_AT, health, route472 } from '@/test-utils/fixtures';
import { renderWithProviders, testQueryClient } from '@/test-utils/render';
import { boardRow } from '@/test-utils/stop-fixtures';

jest.mock('expo-router', () => require('@/test-utils/expo-router-mock'));

installFetchMock();

const stop = detail472.stops[9];
const ARRIVALS = `/routes/990000001/stops/${stop.id}/arrivals`;

let t0 = 0;
let starts: Record<string, number[]> = {};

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

async function renderStop(params: Record<string, string>, client = testQueryClient()) {
  t0 = Date.now();
  return renderWithProviders(<StopArrivalsScreen params={params} />, client);
}

const withSeq = { routeId: '990000001', stopId: stop.id, seq: String(stop.seq) };
const exact = (path: string) => calls().filter((c) => c === path).length;
const localAlert = (partial = {}) => ({
  alert: alert(partial),
  notificationId: null,
  scheduledFor: null,
  notified: false,
  syncedAt: FETCHED_AT,
});

beforeEach(async () => {
  jest.useFakeTimers();
  resetEnv();
  starts = {};
  await i18n.changeLanguage('ko');
  await AsyncStorage.clear();
  alertsStore.reset();
  favoritesStore.reset();
  recentStore.reset();
  favoriteStopsStore.reset();
});
afterEach(() => {
  jest.useRealTimers();
  fetchMock.mockReset();
});

describe('S03 FL-01 parallel requests', () => {
  it('FL-01: seq in the URL → detail 600 ms and arrivals 400 ms both start at 0 ms; arrivals shown at 600 ms (was 1,000)', async () => {
    mockApi({
      '/health': health('live'),
      '/routes/990000001': after(600, detail472, 'detail'),
      [ARRIVALS]: after(400, arrivals(), 'arrivals'),
    });
    await renderStop(withSeq);
    await flush();
    expect(starts).toEqual({ detail: [0], arrivals: [0] });
    await advance(599);
    expect(screen.queryByText('3분 후')).toBeNull(); // arrivals came first but are held
    await advance(1);
    expect(screen.getByText('3분 후')).toBeTruthy();
    // the key built from the URL equals the one from the detail: still exactly one arrivals request
    expect(exact(`GET ${ARRIVALS}?seq=${stop.seq}`)).toBe(1);
  });

  it('FL-01: no seq in the URL → arrivals wait for the detail (unchanged, the seq comes from the detail)', async () => {
    mockApi({
      '/health': health('live'),
      '/routes/990000001': after(600, detail472, 'detail'),
      [ARRIVALS]: after(400, arrivals(), 'arrivals'),
    });
    await renderStop({ routeId: '990000001', stopId: stop.id });
    await advance(600);
    expect(starts.arrivals).toEqual([600]);
    await advance(400);
    expect(screen.getByText('3분 후')).toBeTruthy();
  });

  it('FL-01: polling unchanged — arrivals every 15 s, detail once', async () => {
    mockApi({ '/health': health('live'), '/routes/990000001': detail472, [ARRIVALS]: () => arrivals() });
    await renderStop(withSeq);
    await flush();
    await advance(POLL_INTERVAL_MS);
    expect(exact(`GET ${ARRIVALS}?seq=${stop.seq}`)).toBe(2);
    expect(exact('GET /routes/990000001')).toBe(1);
  });

  it('FL-01: detail has no such stop+seq → not found and the early arrivals query is stopped', async () => {
    const otherSeq = { ...withSeq, seq: '30' };
    mockApi({
      '/health': health('live'),
      '/routes/990000001': after(300, detail472, 'detail'),
      [ARRIVALS]: () => arrivals(),
    });
    await renderStop(otherSeq);
    await advance(300);
    expect(screen.getByTestId('state-not-found')).toBeTruthy();
    expect(screen.queryByText('3분 후')).toBeNull();
    await advance(POLL_INTERVAL_MS * 2);
    expect(exact(`GET ${ARRIVALS}?seq=30`)).toBe(1);
  });

  it('FL-01: detail 404 while arrivals succeed → route not found, arrivals stop', async () => {
    mockApi({
      '/health': health('live'),
      '/routes/990000001': after(500, { status: 404, body: { code: 'NOT_FOUND', message: 'x' } }, 'detail'),
      [ARRIVALS]: after(100, arrivals(), 'arrivals'),
    });
    await renderStop(withSeq);
    await advance(500);
    expect(screen.getByText('노선을 찾을 수 없어요')).toBeTruthy();
    await advance(POLL_INTERVAL_MS * 2);
    expect(exact(`GET ${ARRIVALS}?seq=${stop.seq}`)).toBe(1);
  });

  it('FL-01: invalid params → no request at all', async () => {
    mockApi({ '/health': health('live') });
    await renderStop({ routeId: '990000001', stopId: '../x', seq: '10' });
    await flush();
    expect(calls().filter((c) => c.startsWith('GET /routes'))).toEqual([]);
  });
});

describe('S03 FL-02 stop block from known values', () => {
  const slow = () => ({
    '/health': health('live'),
    '/routes/990000001': after(2_000, detail472, 'detail'),
    [ARRIVALS]: after(400, arrivals(), 'arrivals'),
  });

  it('FL-02: alert card entry → stop name, stop number and route number at 0 ms (was 600 ms+)', async () => {
    alertsStore.reset([localAlert()]);
    mockApi(slow());
    await renderStop(withSeq);
    const info = screen.getByTestId('stop-info');
    expect(within(info).getByText(stop.name)).toBeTruthy();
    expect(within(info).getByText(`정류장 번호 ${stop.ars_id}`)).toBeTruthy();
    expect(within(info).getByText('472')).toBeTruthy();
    expect(screen.getByTestId('state-loading')).toBeTruthy();
    await advance(2_000);
    // same block, values from the detail (direction added), cards replace the skeleton
    expect(screen.getAllByTestId('stop-info')).toHaveLength(1);
    expect(within(screen.getByTestId('stop-info')).getByText(`정류장 번호 ${stop.ars_id} · 신촌역 방면`)).toBeTruthy();
    expect(screen.getByText('3분 후')).toBeTruthy();
  });

  it('FL-02: favorite route + favorite stop → full block with the type badge', async () => {
    favoritesStore.reset([{ route: route472, addedAt: FETCHED_AT, stale: false }]);
    favoriteStopsStore.reset([
      {
        stop: { id: stop.id, ars_id: stop.ars_id, name: stop.name, position: null, direction: '다음정류장', routes: null, route_count: null },
        addedAt: FETCHED_AT,
        stale: false,
      },
    ]);
    mockApi(slow());
    await renderStop(withSeq);
    const info = screen.getByTestId('stop-info');
    expect(within(info).getByText(stop.name)).toBeTruthy();
    expect(within(info).getByText('간선', { includeHiddenElements: true })).toBeTruthy();
    // a StopSummary's direction is the next stop, not the route heading → not shown
    expect(within(info).queryByText(/다음정류장/)).toBeNull();
  });

  it('FL-02: stop board cache → name, number and this route\'s heading', async () => {
    const client = testQueryClient();
    client.setQueryData(queryKeys.stopBoard(stop.id), {
      stop: { id: stop.id, ars_id: stop.ars_id, name: stop.name, position: null, direction: null, routes: null, route_count: null },
      fetched_at: FETCHED_AT,
      rows: [boardRow(route472, stop.seq, { direction: '신촌역' })],
    });
    mockApi(slow());
    await renderStop(withSeq, client);
    expect(within(screen.getByTestId('stop-info')).getByText(`정류장 번호 ${stop.ars_id} · 신촌역 방면`)).toBeTruthy();
    expect(within(screen.getByTestId('stop-info')).getByText('472')).toBeTruthy();
  });

  it('FL-02: corrupt alert values are ignored; nothing known → the original skeleton', async () => {
    alertsStore.reset([localAlert({ stop_name: '', route_name: '' })]);
    mockApi(slow());
    await renderStop(withSeq);
    expect(screen.queryByTestId('stop-info')).toBeNull();
    expect(screen.getByTestId('state-loading')).toBeTruthy();
  });

  it('FL-02: an alert for another stop seq is not used', async () => {
    alertsStore.reset([localAlert({ stop_seq: 30 })]);
    mockApi(slow());
    await renderStop(withSeq);
    // the route number is still known from the alert (same route) but not the stop name
    expect(within(screen.getByTestId('stop-info')).queryByText(stop.name)).toBeNull();
    expect(within(screen.getByTestId('stop-info')).getByTestId('stop-info-pending', { includeHiddenElements: true })).toBeTruthy();
  });

  it('FL-02: a detail error keeps the known block above the error state', async () => {
    alertsStore.reset([localAlert()]);
    mockApi({ ...slow(), '/routes/990000001': { status: 503, body: { code: 'UPSTREAM_QUOTA', message: 'x' } } });
    await renderStop(withSeq);
    await flush();
    expect(screen.getByTestId('state-error')).toBeTruthy();
    expect(within(screen.getByTestId('stop-info')).getByText(stop.name)).toBeTruthy();
  });
});
