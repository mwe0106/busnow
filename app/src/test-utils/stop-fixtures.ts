/** Stop lookup test data shaped like the contract; values mirror the dummy dataset (02 §10-2, §10-6). */
import type { Arrival, RouteSummary, StopBoard, StopBoardRow, StopSummary } from '@/api/types';

import { FETCHED_AT, route470, route472 } from './fixtures';

export const route05: RouteSummary = {
  id: '990000005',
  name: '05',
  type: 'circular',
  start_stop_name: '서울역버스환승센터',
  end_stop_name: '서울역버스환승센터',
  first_bus_time: '05:30',
  last_bus_time: '23:00',
  interval_min: 8,
};
export const route6001: RouteSummary = {
  id: '990000008',
  name: '6001',
  type: 'airport',
  start_stop_name: '인천공항',
  end_stop_name: '동대문역사문화공원',
  first_bus_time: '04:50',
  last_bus_time: '22:30',
  interval_min: 20,
};
export const route9401: RouteSummary = {
  id: '990000006',
  name: '9401',
  type: 'express',
  start_stop_name: '구미동',
  end_stop_name: '잠실광역환승센터',
  first_bus_time: '05:00',
  last_bus_time: '23:30',
  interval_min: 12,
};
export const routeN47: RouteSummary = {
  id: '990000009',
  name: 'N47',
  type: 'night',
  start_stop_name: '수유역',
  end_stop_name: '종로3가',
  first_bus_time: '23:30',
  last_bus_time: '04:00',
  interval_min: 20,
};
export const route1711: RouteSummary = {
  id: '990000010',
  name: '1711',
  type: 'branch',
  start_stop_name: '은평차고지',
  end_stop_name: '종로3가',
  first_bus_time: '04:30',
  last_bus_time: '22:30',
  interval_min: 12,
};
export const routeE01: RouteSummary = {
  id: '990000011',
  name: 'E01',
  type: 'other',
  start_stop_name: '',
  end_stop_name: '',
  first_bus_time: null,
  last_bus_time: null,
  interval_min: null,
};

export const stop90001: StopSummary = {
  id: '991000001',
  ars_id: '90001',
  name: '서울역버스환승센터',
  position: { lat: 37.5543, lng: 126.9727 },
  direction: '남대문로교회',
  routes: [
    { id: route05.id, name: '05', type: 'circular' },
    { id: route470.id, name: '470', type: 'trunk' },
    { id: route6001.id, name: '6001', type: 'airport' },
    { id: route9401.id, name: '9401', type: 'express' },
  ],
  route_count: 4,
};

export const gangnamStops: StopSummary[] = [
  {
    id: '991000013',
    ars_id: '90013',
    name: '강남역',
    position: { lat: 37.4979, lng: 127.0276 },
    direction: '강남공원',
    routes: [
      { id: route472.id, name: '472', type: 'trunk' },
      { id: route9401.id, name: '9401', type: 'express' },
    ],
    route_count: 2,
  },
  {
    id: '991000037',
    ars_id: '90037',
    name: '강남역',
    position: { lat: 37.4981, lng: 127.0278 },
    direction: '선릉사거리',
    routes: [
      { id: route472.id, name: '472', type: 'trunk' },
      { id: route9401.id, name: '9401', type: 'express' },
    ],
    route_count: 2,
  },
  {
    id: '991000179',
    ars_id: '90179',
    name: '강남역',
    position: null,
    direction: '역삼동시장',
    routes: [{ id: '990000003', name: '4712', type: 'branch' }],
    route_count: 1,
  },
  {
    id: '991000191',
    ars_id: null,
    name: '강남역',
    position: null,
    direction: null,
    routes: null,
    route_count: null,
  },
];

export function arrival(eta: number | null, stops: number | null, partial: Partial<Arrival> = {}): Arrival {
  return {
    message: '__SERVER_MSG__',
    eta_seconds: eta,
    stops_away: stops,
    plate_no: '서울75사2520',
    is_last_bus: false,
    vehicle_id: '905100020',
    congestion: 'normal',
    low_floor: true,
    ...partial,
  };
}

export function boardRow(route: RouteSummary, seq: number, partial: Partial<StopBoardRow> = {}): StopBoardRow {
  return {
    route,
    stop_seq: seq,
    direction: '신촌역',
    status: 'ok',
    error_code: null,
    service_status: 'running',
    first: arrival(192, 2),
    second: arrival(665, 6),
    ...partial,
  };
}

/** 서울역버스환승센터 08:10 (02 §10-2 예시): 05 · 470 · 6001 · 9401, all running. */
export function board90001(fetchedAt = FETCHED_AT, shift = 0): StopBoard {
  return {
    stop: stop90001,
    fetched_at: fetchedAt,
    rows: [
      boardRow(route05, 1, { direction: '남대문시장', first: arrival(0 + shift, 0), second: arrival(480 + shift, 1) }),
      boardRow(route470, 42, { direction: '경복궁', first: arrival(413 + shift, 4), second: arrival(2213, 20) }),
      boardRow(route6001, 9, { direction: '동대문역사문화공원', first: arrival(299 + shift, 3), second: arrival(899, 8) }),
      boardRow(route9401, 11, { direction: '잠실광역환승센터', first: arrival(323 + shift, 4), second: arrival(803, 7) }),
    ],
  };
}

export const stop90247: StopSummary = {
  id: '991000247',
  ars_id: '90247',
  name: '종로3가',
  position: null,
  direction: '인사동삼거리',
  routes: [
    { id: route05.id, name: '05', type: 'circular' },
    { id: route1711.id, name: '1711', type: 'branch' },
    { id: routeN47.id, name: 'N47', type: 'night' },
  ],
  route_count: 3,
};

/** 종로3가 at 08:10: 05 running / 1711 suspended / N47 before its 23:30 start (02 §10-6-5). */
export function board90247Morning(): StopBoard {
  return {
    stop: stop90247,
    fetched_at: FETCHED_AT,
    rows: [
      boardRow(route05, 20, { direction: '남대문시장' }),
      boardRow(route1711, 13, { direction: '은평차고지', service_status: 'ended', first: null, second: null }),
      boardRow(routeN47, 21, { direction: '수유역', service_status: 'ended', first: null, second: null }),
    ],
  };
}

/** 종로3가 at 23:33 (02 §10-6-5): 05 last bus arriving soon, N47 first+second, 1711 not running. */
export function board90247Night(): StopBoard {
  return {
    stop: stop90247,
    fetched_at: '2026-12-03T23:33:00+09:00',
    rows: [
      boardRow(route05, 20, { direction: '남대문시장', first: arrival(34, 0, { is_last_bus: true }), second: null }),
      boardRow(routeN47, 21, { direction: '수유역', first: arrival(2038, 9), second: arrival(3238, 14) }),
      boardRow(route1711, 13, { direction: '은평차고지', service_status: 'ended', first: null, second: null }),
    ],
  };
}

/** 공덕역 (EX-18): 472 fine, E01 row error. */
export function board90022(): StopBoard {
  return {
    stop: { ...stop90001, id: '991000022', ars_id: '90022', name: '공덕역', direction: '마포역', routes: [{ id: route472.id, name: '472', type: 'trunk' }], route_count: 1 },
    fetched_at: FETCHED_AT,
    rows: [
      boardRow(route472, 18),
      boardRow(routeE01, 1, {
        direction: null,
        status: 'error',
        error_code: 'UPSTREAM_UNAVAILABLE',
        service_status: 'unknown',
        first: null,
        second: null,
      }),
    ],
  };
}

/** Stop with no routes (EX-17). */
export const board90900: StopBoard = {
  stop: { id: '991000900', ars_id: '90900', name: '광화문광장임시정류장', position: null, direction: null, routes: [], route_count: 0 },
  fetched_at: FETCHED_AT,
  rows: [],
};
