/** Validation of stored stop snapshots (02 §10-8 항목 검증). Invalid items are dropped by the parsers. */
import { safeRouteType, type StopRouteRef, type StopSummary } from '@/api/types';
import { isArsId, isNumericId } from '@/constants/validation';

const MAX_SUMMARY_ROUTES = 5;

function parseRouteRef(value: unknown): StopRouteRef | null {
  if (typeof value !== 'object' || value === null) return null;
  const r = value as Record<string, unknown>;
  if (!isNumericId(r.id) || typeof r.name !== 'string' || r.name.length === 0 || typeof r.type !== 'string') {
    return null;
  }
  return { id: r.id, name: r.name, type: safeRouteType(r.type) };
}

/**
 * A clean StopSummary from a stored value, or null when a required field is invalid. Unknown route
 * types become `other`; `position` is not kept (the app does not use it).
 */
export function toStopSummary(value: unknown): StopSummary | null {
  if (typeof value !== 'object' || value === null) return null;
  const s = value as Record<string, unknown>;
  if (!isNumericId(s.id)) return null;
  if (typeof s.name !== 'string' || s.name.length < 1 || s.name.length > 50) return null;
  if (!(s.ars_id === null || isArsId(s.ars_id))) return null;
  if (!(s.direction === null || typeof s.direction === 'string')) return null;
  let routes: StopRouteRef[] | null = null;
  if (s.routes !== null) {
    if (!Array.isArray(s.routes) || s.routes.length > MAX_SUMMARY_ROUTES) return null;
    routes = [];
    for (const item of s.routes) {
      const ref = parseRouteRef(item);
      if (!ref) return null;
      routes.push(ref);
    }
  }
  const count = s.route_count;
  if (!(count === null || (typeof count === 'number' && Number.isInteger(count) && count >= 0))) return null;
  return {
    id: s.id,
    ars_id: s.ars_id as string | null,
    name: s.name,
    position: null,
    direction: (s.direction as string | null) || null,
    routes,
    route_count: count as number | null,
  };
}

/** Same snapshot content (ignores position) — avoids rewriting storage on every 15 s refresh. */
export function sameStopSnapshot(a: StopSummary, b: StopSummary): boolean {
  return (
    a.id === b.id &&
    a.name === b.name &&
    a.ars_id === b.ars_id &&
    a.direction === b.direction &&
    a.route_count === b.route_count &&
    JSON.stringify(a.routes) === JSON.stringify(b.routes)
  );
}

/** Stored snapshot of a server value (drops position). */
export function snapshotOf(stop: StopSummary): StopSummary {
  return toStopSummary({ ...stop, position: null }) ?? { ...stop, position: null };
}
