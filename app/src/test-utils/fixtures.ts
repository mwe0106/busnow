/** Contract-shaped test data (no network). Values mirror the dummy dataset in 02 §5. */
import type { Alert, Bus, RouteBuses, RouteDetail, RoutePath, RouteSummary, Stop, StopArrivals } from '@/api/types';

export const FETCHED_AT = '2026-12-03T08:10:00+09:00';

export const route472: RouteSummary = {
  id: '990000001',
  name: '472',
  type: 'trunk',
  start_stop_name: '개포동차고지',
  end_stop_name: '신촌역',
  first_bus_time: '04:10',
  last_bus_time: '23:20',
  interval_min: 10,
};

export const route7147: RouteSummary = {
  id: '990000004',
  name: '7147',
  type: 'branch',
  start_stop_name: '노원역',
  end_stop_name: '수락산역',
  first_bus_time: '05:00',
  last_bus_time: '23:40',
  interval_min: 15,
};

export const route1711: RouteSummary = {
  id: '990000010',
  name: '1711',
  type: 'branch',
  start_stop_name: '은평차고지',
  end_stop_name: '홍제역',
  first_bus_time: '05:30',
  last_bus_time: '22:30',
  interval_min: 12,
};

export const route470: RouteSummary = {
  id: '990000002',
  name: '470',
  type: 'trunk',
  start_stop_name: '상암차고지',
  end_stop_name: '경복궁',
  first_bus_time: '04:00',
  last_bus_time: '23:00',
  interval_min: 30,
};

export function makeStops(n: number, turning: number | null, base = 991000100): Stop[] {
  return Array.from({ length: n }, (_, i) => {
    const seq = i + 1;
    return {
      seq,
      id: String(base + seq),
      ars_id: String(90100 + seq),
      name: seq === 1 ? '개포동차고지' : seq === turning ? '신촌역' : `정류장${seq}`,
      position: { lat: 37.48 + seq * 0.002, lng: 127.05 - seq * 0.003 },
      direction: turning !== null && seq >= turning ? '개포동차고지' : '신촌역',
      is_turning_point: seq === turning,
    };
  });
}

export const detail472: RouteDetail = { route: route472, stops: makeStops(41, 21) };
export const detail470: RouteDetail = { route: route470, stops: makeStops(125, 63, 991001000) };
export const detail7147: RouteDetail = { route: route7147, stops: makeStops(29, 15, 991002000) };
export const detail1711: RouteDetail = { route: route1711, stops: makeStops(25, 13, 991003000) };

export function bus(partial: Partial<Bus> & Pick<Bus, 'vehicle_id' | 'stop_seq'>): Bus {
  return {
    plate_no: `서울71사${partial.vehicle_id.slice(-4)}`,
    at_stop: true,
    position: null,
    low_floor: false,
    congestion: 'normal',
    is_last_bus: false,
    ...partial,
  };
}

export function buses472(fetchedAt = FETCHED_AT, shift = 0): RouteBuses {
  return {
    route_id: route472.id,
    fetched_at: fetchedAt,
    service_status: 'running',
    buses: [
      bus({ vehicle_id: '901100024', stop_seq: 1 + shift, at_stop: true, low_floor: true, congestion: 'relaxed' }),
      bus({ vehicle_id: '901100023', stop_seq: 6 + shift, at_stop: false, congestion: 'crowded' }),
      bus({ vehicle_id: '901100017', stop_seq: 30, at_stop: true, plate_no: null, congestion: 'very_crowded' }),
    ],
  };
}

export const endedBuses1711: RouteBuses = {
  route_id: route1711.id,
  fetched_at: FETCHED_AT,
  service_status: 'ended',
  buses: [],
};

export const path472: RoutePath = {
  route_id: route472.id,
  points: detail472.stops.map((s) => s.position!).filter(Boolean),
};

export function arrivals(partial: Partial<StopArrivals> = {}): StopArrivals {
  const stop = detail472.stops[9];
  return {
    route_id: route472.id,
    stop_id: stop.id,
    stop_seq: stop.seq,
    fetched_at: FETCHED_AT,
    service_status: 'running',
    first: {
      message: '__SERVER_MSG__',
      eta_seconds: 192,
      stops_away: 2,
      plate_no: '서울71사1322',
      is_last_bus: false,
      vehicle_id: '901100022',
      congestion: 'normal',
      low_floor: true,
    },
    second: {
      message: '__SERVER_MSG__',
      eta_seconds: 665,
      stops_away: 6,
      plate_no: '서울71사1323',
      is_last_bus: false,
      vehicle_id: '901100023',
      congestion: 'relaxed',
      low_floor: false,
    },
    ...partial,
  };
}

export const health = (mode: string) => ({
  status: 'ok',
  mode,
  usage_day: '2026-12-03',
  upstream_calls: {},
  daily_quota_per_operation: 1000,
  server_time: FETCHED_AT,
});

export function alert(partial: Partial<Alert> = {}): Alert {
  const stop = detail472.stops[9];
  return {
    id: '0b8e4f6a-3c2d-4e1f-8a7b-9c6d5e4f3a21',
    route_id: route472.id,
    route_name: '472',
    stop_id: stop.id,
    stop_seq: stop.seq,
    stop_name: stop.name,
    ars_id: stop.ars_id,
    minutes_before: 3,
    status: 'active',
    created_at: FETCHED_AT,
    expires_at: '2026-12-03T08:40:00+09:00',
    triggered_at: null,
    cancelled_at: null,
    last_eta_seconds: 612,
    last_checked_at: FETCHED_AT,
    ...partial,
  };
}
