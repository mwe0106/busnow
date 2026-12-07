import { queryKeys } from '@/api/query-keys';
import type { LocalAlert } from '@/features/alerts/alerts-store';
import { findRouteSnapshot } from '@/features/snapshots/route-snapshot';
import { findStopArrivalsSnapshot, findStopSnapshot } from '@/features/snapshots/stop-snapshot';
import { alert, FETCHED_AT, route472, route7147 } from '@/test-utils/fixtures';
import { testQueryClient } from '@/test-utils/render';
import { board90001, boardRow, gangnamStops } from '@/test-utils/stop-fixtures';

const ID = route472.id;
const local = (partial = {}): LocalAlert => ({
  alert: alert(partial),
  notificationId: null,
  scheduledFor: null,
  notified: false,
  syncedAt: FETCHED_AT,
});
const none = { favorites: [], recent: [], alerts: [] };

describe('FL-02 route snapshot sources (05 §17-4)', () => {
  it('FL-02: favorites → recent → search cache → stop board → alert, first valid wins', () => {
    const client = testQueryClient();
    const fav = { ...route472, end_stop_name: 'F' };
    const rec = { ...route472, end_stop_name: 'R' };
    const searched = { ...route472, end_stop_name: 'S' };
    client.setQueryData(queryKeys.routeSearch('472'), [searched]);
    const sources = {
      favorites: [{ route: fav, addedAt: FETCHED_AT, stale: false }],
      recent: [{ route: rec, viewedAt: FETCHED_AT }],
      alerts: [local()],
    };
    expect(findRouteSnapshot(ID, sources, client)?.summary?.end_stop_name).toBe('F');
    expect(findRouteSnapshot(ID, { ...sources, favorites: [] }, client)?.summary?.end_stop_name).toBe('R');
    expect(findRouteSnapshot(ID, { ...sources, favorites: [], recent: [] }, client)?.summary?.end_stop_name).toBe('S');
    client.removeQueries({ queryKey: ['routes', 'search'] });
    expect(findRouteSnapshot(ID, { ...none, alerts: [local()] }, client)).toEqual({
      id: ID,
      name: '472',
      type: null,
      summary: null,
    });
  });

  it('FL-02: a stop board row gives a full summary; a partial row gives number + type', () => {
    const client = testQueryClient();
    const board = board90001();
    client.setQueryData(queryKeys.stopBoard(board.stop.id), { ...board, rows: [boardRow(route472, 3)] });
    expect(findRouteSnapshot(ID, none, client)?.summary).toEqual(route472);
    client.setQueryData(queryKeys.stopBoard(board.stop.id), {
      ...board,
      rows: [{ ...boardRow(route472, 3), route: { id: ID, name: '472', type: 'mystery' } }],
    });
    expect(findRouteSnapshot(ID, none, client)).toEqual({ id: ID, name: '472', type: 'other', summary: null });
  });

  it('FL-02: corrupt or other-route values are skipped', () => {
    const client = testQueryClient();
    client.setQueryData(queryKeys.routeSearch('x'), [{ ...route472, name: '' }, { ...route472, interval_min: '10' }, 'junk']);
    client.setQueryData(queryKeys.routeSearch('y'), { not: 'an array' });
    client.setQueryData(queryKeys.routeSearch('z'), [route7147]);
    const badFav = { route: { ...route472, start_stop_name: undefined } as never, addedAt: FETCHED_AT, stale: false };
    expect(findRouteSnapshot(ID, { ...none, favorites: [badFav], alerts: [local({ route_name: ' ' })] }, client)).toBeNull();
    expect(findRouteSnapshot('not-an-id', none, client)).toBeNull();
  });
});

describe('FL-02 stop snapshots', () => {
  it('FL-02: S08 findStopSnapshot keeps its order and skips corrupt stored stops', () => {
    const client = testQueryClient();
    const stop = gangnamStops[0];
    client.setQueryData(queryKeys.stopSearch('강남역'), gangnamStops);
    expect(findStopSnapshot(stop.id, [], [], client)).toBe(gangnamStops[0]);
    const corrupt = { stop: { ...stop, ars_id: '12' }, addedAt: FETCHED_AT, stale: false };
    expect(findStopSnapshot(stop.id, [corrupt], [], client)).toBe(gangnamStops[0]);
    const fav = { stop: { ...stop, name: '즐겨찾기 이름' }, addedAt: FETCHED_AT, stale: false };
    expect(findStopSnapshot(stop.id, [fav], [], client)?.name).toBe('즐겨찾기 이름');
  });

  it('FL-02: S03 snapshot — alert first, ARS validated, direction only from a board row of this route', () => {
    const client = testQueryClient();
    const a = alert();
    const sources = { alerts: [local({ ars_id: 'bad' })], favoriteStops: [], recentStops: [], route: null };
    expect(findStopArrivalsSnapshot(ID, a.stop_id, a.stop_seq, sources, client)).toEqual({
      stopName: a.stop_name,
      arsId: null,
      direction: null,
      route: null,
    });
    client.setQueryData(queryKeys.stopBoard(a.stop_id), {
      stop: { id: a.stop_id, ars_id: '90110', name: 'Board', position: null, direction: 'next', routes: null, route_count: null },
      fetched_at: FETCHED_AT,
      rows: [boardRow(route7147, 4, { direction: 'other route' }), boardRow(route472, a.stop_seq, { direction: '신촌역' })],
    });
    expect(findStopArrivalsSnapshot(ID, a.stop_id, a.stop_seq, { ...sources, alerts: [] }, client)).toEqual({
      stopName: 'Board',
      arsId: '90110',
      direction: '신촌역',
      route: null,
    });
    expect(findStopArrivalsSnapshot(ID, '991000999', 1, { ...sources, alerts: [] }, client)).toBeNull();
  });
});
