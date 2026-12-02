import { buildStopItems, busesKey, findStopIndex } from '@/features/route-detail/build-stop-items';
import { isOld, isStale, pickBanner } from '@/features/route-detail/realtime-status';
import { buses472, detail472 } from '@/test-utils/fixtures';

describe('banner priority offline > refresh failed > service ended [USA-12]', () => {
  it.each([
    [{ online: false, hasData: true, refreshFailed: true, serviceStatus: 'ended' }, 'offline'],
    [{ online: true, hasData: true, refreshFailed: true, serviceStatus: 'ended' }, 'refreshFailed'],
    [{ online: true, hasData: true, refreshFailed: false, serviceStatus: 'ended' }, 'serviceEnded'],
    [{ online: true, hasData: true, refreshFailed: false, serviceStatus: 'running' }, null],
    [{ online: false, hasData: false, refreshFailed: false, serviceStatus: null }, null],
  ] as const)('%p → %p', (input, expected) => {
    expect(pickBanner(input)).toBe(expected);
  });

  it('stale style when offline or refresh failed; old after 45 s', () => {
    expect(isStale({ online: false, refreshFailed: false })).toBe(true);
    expect(isStale({ online: true, refreshFailed: false })).toBe(false);
    expect(isOld(1_000, 46_001)).toBe(true);
    expect(isOld(1_000, 40_000)).toBe(false);
  });
});

describe('stop items', () => {
  it('adds one turnaround divider after the turning stop [AC-02-7]', () => {
    const items = buildStopItems(detail472.stops, buses472().buses);
    expect(items.filter((i) => i.type === 'turning')).toHaveLength(1);
    const idx = items.findIndex((i) => i.type === 'turning');
    expect(items[idx - 1]).toMatchObject({ type: 'stop', stop: { seq: 21 } });
  });

  it('groups buses by stop and finds the deep-link row', () => {
    const items = buildStopItems(detail472.stops, buses472().buses);
    const first = items[0];
    expect(first.type === 'stop' && first.buses.map((b) => b.vehicle_id)).toEqual(['901100024']);
    expect(findStopIndex(items, detail472.stops[29].id, 30)).toBeGreaterThan(29);
    expect(findStopIndex(items, null, 999)).toBe(-1);
  });

  it('bus key changes only with bus content', () => {
    const a = buses472().buses;
    expect(busesKey(a)).toBe(busesKey(buses472('2026-12-03T08:10:15+09:00').buses));
    expect(busesKey(a)).not.toBe(busesKey(a.map((b) => ({ ...b, at_stop: !b.at_stop }))));
  });
});
