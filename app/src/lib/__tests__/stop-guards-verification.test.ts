/**
 * Verification stage, stop lookup round (06 SEC-25·27·28): client-side guards for stop search input,
 * S08 deep links and stored stop snapshots, checked against hostile values. The parity table pins the
 * app's decision to what the dummy server answered in the 2026-12-04 smoke run (07 §10).
 */
import { checkStopSearchInput } from '@/constants/validation';
import { parseFavoriteStops, toggleFavoriteStop } from '@/features/favorites/favorite-stops-store';
import { parseRecentStops } from '@/features/favorites/recent-stops-store';
import { toStopSummary } from '@/features/favorites/stop-summary';
import { parseSearchTab } from '@/features/search/search-tab-store';
import { parseStopBoardParams, stopBoardHref } from '@/lib/route-params';
import { stop90001 } from '@/test-utils/stop-fixtures';

describe('stop search input: the app never sends what the server would reject [SEC-25]', () => {
  // [input, server status observed in the smoke run, app must send?]
  const PARITY: [string, number, boolean][] = [
    ['９０００１', 422, false], // full-width digits
    ['9000', 422, false],
    ['900011', 422, false],
    ['472', 422, false],
    ['90001', 200, true],
    ['9 0 0 0 1', 200, true],
    ['강남역;', 422, false],
    ['강-남', 422, false],
    ['<script>', 422, false],
    ['가'.repeat(21), 422, false],
    ['   ', 422, false],
    ['역', 422, false],
    ['a', 422, false],
    ['ab', 200, true],
    ['ㄱㄴ', 200, true],
    ['강남역', 200, true],
    ['\t강남역', 200, true],
    ['강　남', 422, false], // ideographic space
    ['강 남', 422, false], // no-break space
    ['강남역\n', 200, true],
    ['\u{1F68C}', 422, false],
  ];
  it.each(PARITY)('%p → server %d, app sends: %p', (input, status, sends) => {
    const check = checkStopSearchInput(input);
    expect(check.kind === 'ok').toBe(sends);
    expect(status === 200).toBe(sends);
  });

  it('what is sent has no spaces and is 2–20 characters or exactly 5 digits', () => {
    for (const [input] of PARITY) {
      const check = checkStopSearchInput(input);
      if (check.kind !== 'ok') continue;
      expect(check.query).not.toMatch(/\s/);
      expect(check.mode === 'ars' ? /^[0-9]{5}$/.test(check.query) : check.query.length >= 2 && check.query.length <= 20).toBe(true);
    }
  });
});

describe('S08 deep link /stops/[stopId]?ars= [SEC-27] [AC-08-24]', () => {
  it.each([
    [{ stopId: 'abc' }],
    [{ stopId: '../settings' }],
    [{ stopId: '９９１' }],
    [{ stopId: '991000001 ' }],
    [{ stopId: '1'.repeat(13) }],
    [{ stopId: '9'.repeat(10_000) }],
    [{ stopId: ['991000001', '991000002'] }],
    [{ stopId: '' }],
    [{}],
  ])('%p → not found without a request', (raw) => {
    expect(parseStopBoardParams(raw)).toBeNull();
  });

  it.each(['9000', '900011', '９０００１', 'abcde', '90001\n', '1'.repeat(10_000)])('ars %p is ignored, the screen still opens', (ars) => {
    expect(parseStopBoardParams({ stopId: '991000001', ars })).toEqual({ stopId: '991000001', arsHint: null });
  });

  it('repeated ars is ignored; href never carries an invalid hint', () => {
    expect(parseStopBoardParams({ stopId: '991000001', ars: ['90001', '90002'] })).toEqual({ stopId: '991000001', arsHint: null });
    expect(stopBoardHref('991000001', '9000')).toBe('/stops/991000001');
    expect(stopBoardHref('991000001', '90001&x=1')).toBe('/stops/991000001');
    expect(stopBoardHref('991000001', '90001')).toBe('/stops/991000001?ars=90001');
  });
});

describe('stored stop snapshots [SEC-28] [AC-09-10]', () => {
  const valid = { ...stop90001 };
  it.each([
    [{ ...valid, id: '../x' }],
    [{ ...valid, id: 991000001 }],
    [{ ...valid, name: '' }],
    [{ ...valid, name: 'x'.repeat(51) }],
    [{ ...valid, ars_id: '9000a' }],
    [{ ...valid, ars_id: 90001 }],
    [{ ...valid, direction: 5 }],
    [{ ...valid, routes: new Array(6).fill({ id: '990000001', name: '472', type: 'trunk' }) }],
    [{ ...valid, routes: [{ id: '../1', name: '472', type: 'trunk' }] }],
    [{ ...valid, routes: 'x' }],
    [{ ...valid, route_count: -1 }],
    [{ ...valid, route_count: 1.5 }],
    [{ ...valid, route_count: '3' }],
    [null],
    ['stop'],
  ])('invalid item %# is dropped', (item) => {
    expect(toStopSummary(item)).toBeNull();
  });

  it('unknown route type becomes other; position and extra keys are not kept', () => {
    const parsed = toStopSummary({
      ...valid,
      routes: [{ id: '990000001', name: '472', type: 'spaceship' }],
      position: { lat: 1, lng: 2 },
      __proto__: { polluted: true },
      extra: 'x',
    });
    expect(parsed?.routes?.[0].type).toBe('other');
    expect(parsed?.position).toBeNull();
    expect(Object.keys(parsed ?? {})).not.toContain('extra');
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('whole-document corruption starts empty; huge lists are cut to the limits', () => {
    for (const raw of [null, '{', 42, { version: 2, items: [] }, { version: 1, items: 'x' }]) {
      expect(parseFavoriteStops(raw)).toEqual([]);
      expect(parseRecentStops(raw)).toEqual([]);
    }
    const many = Array.from({ length: 500 }, (_, i) => ({
      stop: { ...valid, id: String(991000001 + i) },
      addedAt: '2026-12-04T00:00:00.000Z',
      viewedAt: '2026-12-04T00:00:00.000Z',
      stale: false,
    }));
    expect(parseFavoriteStops({ version: 1, items: many }).length).toBe(20);
    expect(parseRecentStops({ version: 1, items: many }).length).toBe(10);
  });

  it('search tab value: anything but "stops" falls back to routes', () => {
    for (const raw of [null, 'stops', { version: 1, value: 'admin' }, { version: 1, value: 'stops' }, { version: 9, value: 'stops' }]) {
      const tab = parseSearchTab(raw);
      expect(['routes', 'stops']).toContain(tab);
    }
    expect(parseSearchTab({ version: 1, value: 'admin' })).toBe('routes');
  });

  it('favorites cannot grow past 20 through toggling', () => {
    let items = parseFavoriteStops(null);
    for (let i = 0; i < 25; i += 1) {
      const r = toggleFavoriteStop(items, { ...valid, id: String(991000001 + i) }, '2026-12-04T00:00:00.000Z');
      expect(r.result).toBe(i < 20 ? 'added' : 'full');
      items = r.items;
    }
    expect(items.length).toBe(20);
  });
});
