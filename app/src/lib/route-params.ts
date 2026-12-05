/**
 * Deep-link / route parameter validation (02 §8-2, SEC-21). Invalid → the screen shows "not found"
 * without making a request. Arrays (repeated query keys) are rejected.
 */
import { isArsId, isNumericId, parseSeq } from '@/constants/validation';

type Raw = string | string[] | undefined;

export type RouteParams = { routeId: string; stopId: string | null; seq: number | null };
export type StopParams = { routeId: string; stopId: string; seq: number | null };

function single(value: Raw): string | undefined | null {
  if (Array.isArray(value)) return null; // repeated key → invalid
  return value;
}

export function parseRouteParams(raw: { routeId?: Raw; stop?: Raw; seq?: Raw }): RouteParams | null {
  const routeId = single(raw.routeId);
  if (!isNumericId(routeId)) return null;
  const stop = single(raw.stop);
  const seqRaw = single(raw.seq);
  if (stop === null || seqRaw === null) return null;
  const stopId = stop === undefined || stop === '' ? null : stop;
  if (stopId !== null && !isNumericId(stopId)) return null;
  let seq: number | null = null;
  if (seqRaw !== undefined && seqRaw !== '') {
    seq = parseSeq(seqRaw);
    if (seq === null) return null;
  }
  return { routeId, stopId, seq };
}

export function parseStopParams(raw: { routeId?: Raw; stopId?: Raw; seq?: Raw }): StopParams | null {
  const parsed = parseRouteParams({ routeId: raw.routeId, stop: raw.stopId, seq: raw.seq });
  if (!parsed || parsed.stopId === null) return null;
  return { routeId: parsed.routeId, stopId: parsed.stopId, seq: parsed.seq };
}

export function routeHref(routeId: string, stopId?: string | null, seq?: number | null): string {
  const q: string[] = [];
  if (stopId) q.push(`stop=${stopId}`);
  if (seq) q.push(`seq=${seq}`);
  return `/routes/${routeId}${q.length ? `?${q.join('&')}` : ''}`;
}

export function stopHref(routeId: string, stopId: string, seq: number): string {
  return `/routes/${routeId}/stops/${stopId}?seq=${seq}`;
}

export type StopBoardParams = { stopId: string; arsHint: string | null };

/**
 * S08 deep link `/stops/{stopId}?ars=` (EX-21, 05 §16-3). Invalid stop id → null (no request).
 * `ars` is only a lookup hint: a malformed value is ignored rather than blocking the screen.
 */
export function parseStopBoardParams(raw: { stopId?: Raw; ars?: Raw }): StopBoardParams | null {
  const stopId = single(raw.stopId);
  if (!isNumericId(stopId)) return null;
  const ars = single(raw.ars);
  return { stopId, arsHint: isArsId(ars) ? ars : null };
}

export function stopBoardHref(stopId: string, arsId?: string | null): string {
  return `/stops/${stopId}${isArsId(arsId) ? `?ars=${arsId}` : ''}`;
}
