import type { RouteSummary } from '@/api/types';
import { isNumericId } from '@/constants/validation';

const optString = (v: unknown) => v === null || typeof v === 'string';

/** Structural check of a stored RouteSummary snapshot (02 §8-2 "로컬 저장"). */
export function isRouteSummary(value: unknown): value is RouteSummary {
  if (typeof value !== 'object' || value === null) return false;
  const r = value as Record<string, unknown>;
  return (
    isNumericId(r.id) &&
    typeof r.name === 'string' &&
    r.name.length > 0 &&
    typeof r.type === 'string' &&
    typeof r.start_stop_name === 'string' &&
    typeof r.end_stop_name === 'string' &&
    optString(r.first_bus_time) &&
    optString(r.last_bus_time) &&
    (r.interval_min === null || typeof r.interval_min === 'number')
  );
}

export const isIsoString = (v: unknown): v is string => typeof v === 'string' && !Number.isNaN(Date.parse(v));
