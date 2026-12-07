import { type QueryClient, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { type RouteSummary, type RouteType, safeRouteType } from '@/api/types';
import { isNumericId } from '@/constants/validation';
import { type LocalAlert, useLocalAlerts } from '@/features/alerts/alerts-store';
import { type FavoriteItem, useFavorites } from '@/features/favorites/favorites-store';
import { type RecentItem, useRecent } from '@/features/favorites/recent-store';
import { isRouteSummary } from '@/features/favorites/route-summary';

import { findInQueries } from './query-cache';

/**
 * What the app already knows about a route before its detail arrives (FL-02, 05 §17-4). `summary` is
 * the full RouteSummary (favorites, recent, search results, stop board rows); a local alert only
 * knows the number. Never passed off as a RouteDetail.
 */
export type RouteSnapshot = { id: string; name: string; type: RouteType | null; summary: RouteSummary | null };

export type RouteSnapshotSources = { favorites: FavoriteItem[]; recent: RecentItem[]; alerts: LocalAlert[] };

const nonEmpty = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;

export function routeSnapshotOf(route: RouteSummary): RouteSnapshot {
  return { id: route.id, name: route.name, type: safeRouteType(route.type), summary: route };
}

function fullFrom(value: unknown, routeId: string): RouteSnapshot | null {
  return isRouteSummary(value) && value.id === routeId ? routeSnapshotOf(value) : null;
}

/** A stop board row's `route`: a full RouteSummary; if only id/name(/type) are valid, number (+type). */
function fromBoard(data: unknown, routeId: string): RouteSnapshot | null {
  const rows = (data as { rows?: unknown } | null)?.rows;
  if (!Array.isArray(rows)) return null;
  for (const row of rows) {
    const r = (row as { route?: unknown } | null)?.route as Record<string, unknown> | undefined;
    if (!r || r.id !== routeId || !isNumericId(r.id) || !nonEmpty(r.name)) continue;
    return (
      fullFrom(r, routeId) ?? {
        id: routeId,
        name: r.name,
        type: typeof r.type === 'string' ? safeRouteType(r.type) : null,
        summary: null,
      }
    );
  }
  return null;
}

/**
 * Order: favorites → recent → route search cache → stop board cache → local alerts. Invalid
 * (corrupt) candidates and other routes' values are skipped.
 */
export function findRouteSnapshot(
  routeId: string,
  { favorites, recent, alerts }: RouteSnapshotSources,
  client: QueryClient,
): RouteSnapshot | null {
  for (const item of favorites) {
    const hit = fullFrom(item.route, routeId);
    if (hit) return hit;
  }
  for (const item of recent) {
    const hit = fullFrom(item.route, routeId);
    if (hit) return hit;
  }
  const searched = findInQueries(client, ['routes', 'search'], (data) => {
    if (!Array.isArray(data)) return null;
    for (const value of data) {
      const hit = fullFrom(value, routeId);
      if (hit) return hit;
    }
    return null;
  });
  if (searched) return searched;
  const boarded = findInQueries(client, ['stops'], (data, key) =>
    key[2] === 'board' ? fromBoard(data, routeId) : null,
  );
  if (boarded) return boarded;
  const alert = alerts.find((a) => a.alert.route_id === routeId && nonEmpty(a.alert.route_name));
  return alert ? { id: routeId, name: alert.alert.route_name, type: null, summary: null } : null;
}

/** Snapshot for the screen's first frame. Computed on render; cache changes are not subscribed. */
export function useRouteSnapshot(routeId: string | null): RouteSnapshot | null {
  const client = useQueryClient();
  const favorites = useFavorites();
  const recent = useRecent();
  const alerts = useLocalAlerts();
  return useMemo(
    () => (routeId ? findRouteSnapshot(routeId, { favorites, recent, alerts }, client) : null),
    [routeId, favorites, recent, alerts, client],
  );
}
