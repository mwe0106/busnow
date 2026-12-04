import { busLatLng, canDrawMap, computeBounds, makeProjector, nearestStop } from '@/features/route-map/projection';
import { bus, detail472 } from '@/test-utils/fixtures';

describe('route map projection (03 §5-1)', () => {
  const pts = [
    { lat: 37.5, lng: 127.0 },
    { lat: 37.6, lng: 127.2 },
  ];

  it('bounds ignore nulls', () => {
    expect(computeBounds([pts[0], null, pts[1]])).toEqual({ latMin: 37.5, latMax: 37.6, lngMin: 127.0, lngMax: 127.2 });
    expect(computeBounds([])).toBeNull();
  });

  it('keeps aspect ratio, north up, fits inside the padded box and centers', () => {
    const b = computeBounds(pts)!;
    const project = makeProjector(b, { width: 400, height: 400 }, 36);
    const sw = project(pts[0]);
    const ne = project(pts[1]);
    expect(ne.y).toBeLessThan(sw.y); // north is up
    expect(sw.x).toBeCloseTo(36);
    expect(ne.x).toBeCloseTo(364);
    // same scale on both axes: height/width ratio equals 0.1 / (0.2·cos φ)
    const cos = Math.cos((37.55 * Math.PI) / 180);
    expect((sw.y - ne.y) / (ne.x - sw.x)).toBeCloseTo(0.1 / (0.2 * cos), 5);
    expect((sw.y + ne.y) / 2).toBeCloseTo(200); // vertically centered
  });

  it('places a bus at its stop when stopped or without a position (EX-12)', () => {
    const stops = detail472.stops;
    expect(busLatLng(bus({ vehicle_id: '1', stop_seq: 3, at_stop: true, position: { lat: 1, lng: 1 } }), stops)).toEqual(stops[2].position);
    expect(busLatLng(bus({ vehicle_id: '1', stop_seq: 3, at_stop: false, position: { lat: 37.5, lng: 127 } }), stops)).toEqual({ lat: 37.5, lng: 127 });
    expect(busLatLng(bus({ vehicle_id: '1', stop_seq: 3, at_stop: false, position: null }), stops)).toEqual(stops[2].position);
    expect(busLatLng(bus({ vehicle_id: '1', stop_seq: 99, at_stop: false, position: null }), stops)).toBeNull();
  });

  it('picks the nearest stop within 24 px of a tap', () => {
    const s = detail472.stops;
    const placed = [
      { stop: s[0], point: { x: 10, y: 10 } },
      { stop: s[1], point: { x: 40, y: 10 } },
    ];
    expect(nearestStop(placed, { x: 30, y: 12 })?.seq).toBe(2);
    expect(nearestStop(placed, { x: 200, y: 200 })).toBeNull();
  });

  it('needs two located points', () => {
    expect(canDrawMap([], [])).toBe(false);
    expect(canDrawMap(pts, [])).toBe(true);
  });
});
