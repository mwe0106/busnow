import { type QueryClient, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { queryKeys } from '@/api/query-keys';
import type { StopSummary } from '@/api/types';
import { isArsId } from '@/constants/validation';
import { type LocalAlert, useLocalAlerts } from '@/features/alerts/alerts-store';
import { type FavoriteStopItem, useFavoriteStops } from '@/features/favorites/favorite-stops-store';
import { useFavorites } from '@/features/favorites/favorites-store';
import { type RecentStopItem, useRecentStops } from '@/features/favorites/recent-stops-store';
import { useRecent } from '@/features/favorites/recent-store';
import { toStopSummary } from '@/features/favorites/stop-summary';

import { findInQueries } from './query-cache';
import { findRouteSnapshot, type RouteSnapshot } from './route-snapshot';

const nonEmpty = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;

/**
 * A stop snapshot the app already knows (05 §16-3): favorites → recent → stop search results in the
 * query cache. Shown before the first board response and used for the `ars_id` hint. Corrupt
 * entries are skipped (05 §17-4).
 */
export function findStopSnapshot(
  stopId: string,
  favorites: FavoriteStopItem[],
  recent: RecentStopItem[],
  client: QueryClient,
): StopSummary | null {
  const valid = (value: unknown) => {
    const stop = toStopSummary(value);
    return stop && stop.id === stopId ? stop : null;
  };
  for (const item of favorites) {
    const hit = valid(item.stop);
    if (hit) return item.stop;
  }
  for (const item of recent) {
    const hit = valid(item.stop);
    if (hit) return item.stop;
  }
  return findInQueries(client, ['stops', 'search'], (data) => {
    if (!Array.isArray(data)) return null;
    for (const value of data) {
      if (valid(value)) return value as StopSummary;
    }
    return null;
  });
}

/** S03 header before the route detail arrives (FL-02). Unknown parts are null. */
export type StopArrivalsSnapshot = {
  stopName: string | null;
  arsId: string | null;
  /** Where the route heads from this stop — only from a board row of the same route. */
  direction: string | null;
  route: RouteSnapshot | null;
};

type BoardHit = { name: string; arsId: string | null; direction: string | null };

function fromBoard(data: unknown, routeId: string, stopId: string, seq: number | null): BoardHit | null {
  const board = data as { stop?: unknown; rows?: unknown } | null;
  const stop = toStopSummary(board?.stop);
  if (!stop || stop.id !== stopId) return null;
  let direction: string | null = null;
  if (Array.isArray(board?.rows)) {
    const row = board.rows.find((r: unknown) => {
      const x = r as { route?: { id?: unknown }; stop_seq?: unknown } | null;
      return x?.route?.id === routeId && (seq === null || x.stop_seq === seq);
    }) as { direction?: unknown } | undefined;
    if (row && nonEmpty(row.direction)) direction = row.direction;
  }
  return { name: stop.name, arsId: stop.ars_id, direction };
}

export type StopArrivalsSources = {
  alerts: LocalAlert[];
  favoriteStops: FavoriteStopItem[];
  recentStops: RecentStopItem[];
  route: RouteSnapshot | null;
};

/**
 * Stop name / ARS: local alert for this route+stop(+seq) → stop board cache → stop favorites,
 * recent, search cache. Direction: board row of this route only (a StopSummary's `direction` is the
 * next stop, not the route's heading). Null when neither the stop name nor the route is known.
 */
export function findStopArrivalsSnapshot(
  routeId: string,
  stopId: string,
  seq: number | null,
  { alerts, favoriteStops, recentStops, route }: StopArrivalsSources,
  client: QueryClient,
): StopArrivalsSnapshot | null {
  const board = fromBoard(client.getQueryData(queryKeys.stopBoard(stopId)), routeId, stopId, seq);
  const alert = alerts.find(
    (a) =>
      a.alert.route_id === routeId &&
      a.alert.stop_id === stopId &&
      (seq === null || a.alert.stop_seq === seq) &&
      nonEmpty(a.alert.stop_name),
  );
  let stopName: string | null = null;
  let arsId: string | null = null;
  if (alert) {
    stopName = alert.alert.stop_name;
    arsId = isArsId(alert.alert.ars_id) ? alert.alert.ars_id : null;
  } else if (board) {
    stopName = board.name;
    arsId = board.arsId;
  } else {
    const known = findStopSnapshot(stopId, favoriteStops, recentStops, client);
    if (known) {
      stopName = known.name;
      arsId = isArsId(known.ars_id) ? known.ars_id : null;
    }
  }
  if (stopName === null && route === null) return null;
  return { stopName, arsId, direction: board?.direction ?? null, route };
}

export function useStopArrivalsSnapshot(
  routeId: string | null,
  stopId: string | null,
  seq: number | null,
): StopArrivalsSnapshot | null {
  const client = useQueryClient();
  const alerts = useLocalAlerts();
  const favorites = useFavorites();
  const recent = useRecent();
  const favoriteStops = useFavoriteStops();
  const recentStops = useRecentStops();
  return useMemo(() => {
    if (!routeId || !stopId) return null;
    const route = findRouteSnapshot(routeId, { favorites, recent, alerts }, client);
    return findStopArrivalsSnapshot(routeId, stopId, seq, { alerts, favoriteStops, recentStops, route }, client);
  }, [routeId, stopId, seq, alerts, favorites, recent, favoriteStops, recentStops, client]);
}
