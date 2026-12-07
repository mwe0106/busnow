/**
 * Query hooks and option factories (05 §3). Realtime hooks take `active` (screen focused, app in
 * foreground, online) and poll every 15 s only while it is true; otherwise no request at all.
 */
import { queryOptions, useQuery } from '@tanstack/react-query';

import {
  HEALTH_STALE_MS,
  POLL_INTERVAL_MS,
  SEARCH_STALE_MS,
  STATIC_STALE_MS,
} from '@/constants/config';

import { apiGet } from './client';
import { queryKeys } from './query-keys';
import type {
  Health,
  RouteBuses,
  RouteDetail,
  RoutePath,
  RouteSummary,
  StopArrivals,
  StopBoard,
  StopSummary,
} from './types';

/**
 * `/health` options shared by the demo badge / settings (`useHealth`) and the root warm-up
 * (05 §17-2), so both use one cache entry and one in-flight request.
 */
export function healthQueryOptions() {
  return queryOptions({
    queryKey: queryKeys.health(),
    queryFn: ({ signal }) => apiGet<Health>('/health', {}, signal),
    staleTime: HEALTH_STALE_MS,
    retry: false,
  });
}

export function useHealth() {
  return useQuery(healthQueryOptions());
}

/** Route number search. Static data: cached for a day on the server, an hour here. */
export function useRouteSearch(query: string) {
  return useQuery({
    queryKey: queryKeys.routeSearch(query),
    queryFn: ({ signal }) => apiGet<RouteSummary[]>('/routes', { q: query }, signal),
    enabled: query.length > 0,
    staleTime: SEARCH_STALE_MS,
  });
}

/** Route + stops. Shared by S02 and S03, so moving between them makes no extra request (NFR-03). */
export function useRouteDetail(routeId: string | null) {
  return useQuery({
    queryKey: queryKeys.routeDetail(routeId ?? ''),
    queryFn: ({ signal }) => apiGet<RouteDetail>(`/routes/${routeId}`, {}, signal),
    enabled: routeId !== null,
    staleTime: STATIC_STALE_MS,
    gcTime: STATIC_STALE_MS,
  });
}

export function useRoutePath(routeId: string | null, enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.routePath(routeId ?? ''),
    queryFn: ({ signal }) => apiGet<RoutePath>(`/routes/${routeId}/path`, {}, signal),
    enabled: enabled && routeId !== null,
    staleTime: STATIC_STALE_MS,
    gcTime: STATIC_STALE_MS,
  });
}

const realtime = (active: boolean) =>
  ({
    staleTime: 0,
    refetchInterval: active ? POLL_INTERVAL_MS : false,
    refetchIntervalInBackground: false,
  }) as const;

export function useRouteBusesQuery(routeId: string | null, active: boolean) {
  return useQuery({
    queryKey: queryKeys.routeBuses(routeId ?? ''),
    queryFn: ({ signal }) => apiGet<RouteBuses>(`/routes/${routeId}/buses`, {}, signal),
    enabled: active && routeId !== null,
    ...realtime(active),
  });
}

export function useStopArrivalsQuery(
  routeId: string | null,
  stopId: string | null,
  seq: number | null,
  active: boolean,
) {
  const valid = routeId !== null && stopId !== null && seq !== null;
  return useQuery({
    queryKey: queryKeys.stopArrivals(routeId ?? '', stopId ?? '', seq ?? 0),
    queryFn: ({ signal }) =>
      apiGet<StopArrivals>(`/routes/${routeId}/stops/${stopId}/arrivals`, { seq: seq ?? undefined }, signal),
    enabled: active && valid,
    ...realtime(active),
  });
}

/** Stop search by name or 5-digit stop number (FR-28). `query` is already validated ('' = none). */
export function useStopSearch(query: string) {
  return useQuery({
    queryKey: queryKeys.stopSearch(query),
    queryFn: ({ signal }) => apiGet<StopSummary[]>('/stops', { q: query }, signal),
    enabled: query.length > 0,
    staleTime: SEARCH_STALE_MS,
  });
}

/** Board data without routes (rows: []) is not polled and not refetched on focus (EX-17). */
const hasRows = (data: StopBoard | undefined) => data === undefined || data.rows.length > 0;

/**
 * S08 board: ONE request per refresh for the whole stop (D7, NFR-19). `arsHint` is sent as
 * `?ars_id=` when it is a 5-digit number; it is not part of the key (it does not change the answer).
 */
export function useStopBoardQuery(stopId: string | null, arsHint: string | null, active: boolean) {
  return useQuery({
    queryKey: queryKeys.stopBoard(stopId ?? ''),
    queryFn: ({ signal }) =>
      apiGet<StopBoard>(`/stops/${stopId}/arrivals`, { ars_id: arsHint ?? undefined }, signal),
    enabled: active && stopId !== null,
    staleTime: (query) => (hasRows(query.state.data) ? 0 : Infinity),
    refetchInterval: (query) => (active && hasRows(query.state.data) ? POLL_INTERVAL_MS : false),
    refetchIntervalInBackground: false,
  });
}
