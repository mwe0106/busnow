import { parseRouteParams, parseStopParams, routeHref, stopHref } from '@/lib/route-params';

describe('parseRouteParams (deep links) [SEC-21]', () => {
  it('accepts a numeric route id with optional stop and seq', () => {
    expect(parseRouteParams({ routeId: '990000001' })).toEqual({ routeId: '990000001', stopId: null, seq: null });
    expect(parseRouteParams({ routeId: '990000001', stop: '991000014', seq: '10' })).toEqual({
      routeId: '990000001',
      stopId: '991000014',
      seq: 10,
    });
  });

  it.each([
    ['abc'],
    ['../settings'],
    ['990000001%2F..'],
    ['1234567890123'],
    [''],
    ['１２３'],
    ['-1'],
    ['1.5'],
    ['x'.repeat(10_000)],
    [['990000001', '990000002']],
    [undefined],
  ])('rejects routeId %p [AC-07-10]', (routeId) => {
    expect(parseRouteParams({ routeId: routeId as string })).toBeNull();
  });

  it.each([
    [{ stop: 'abc' }],
    [{ stop: ['1', '2'] }],
    [{ seq: '0' }],
    [{ seq: '501' }],
    [{ seq: '1e2' }],
    [{ seq: '010' }],
    [{ seq: ['1', '2'] }],
  ])('rejects bad stop/seq %p', (extra) => {
    expect(parseRouteParams({ routeId: '990000001', ...(extra as object) })).toBeNull();
  });

  it('stop params require a stop id', () => {
    expect(parseStopParams({ routeId: '990000001', stopId: '991000014', seq: '10' })).toEqual({
      routeId: '990000001',
      stopId: '991000014',
      seq: 10,
    });
    expect(parseStopParams({ routeId: '990000001' })).toBeNull();
  });

  it('builds hrefs', () => {
    expect(routeHref('1', '2', 3)).toBe('/routes/1?stop=2&seq=3');
    expect(routeHref('1')).toBe('/routes/1');
    expect(stopHref('1', '2', 3)).toBe('/routes/1/stops/2?seq=3');
  });
});
