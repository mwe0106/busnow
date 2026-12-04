/**
 * Arrival wording built from eta_seconds / stops_away in the UI language (01 D4, 03 §6-5).
 * The server's Korean `message` is never shown.
 */
import type { TFunction } from 'i18next';

import type { Arrival } from '@/api/types';

/** "곧 도착" under 60 s, else floored minutes; 60 min and more as "N h M min" (03 H9). */
export function formatEta(t: TFunction, etaSeconds: number): string {
  if (etaSeconds < 60) return t('arrival.soon');
  const totalMin = Math.floor(etaSeconds / 60);
  if (totalMin >= 60) return t('arrival.inHoursMinutes', { h: Math.floor(totalMin / 60), min: totalMin % 60 });
  return t('arrival.inMinutes', { min: totalMin });
}

export function formatStopsAway(t: TFunction, stopsAway: number | null | undefined): string | null {
  return stopsAway != null && stopsAway >= 1 ? t('arrival.stopsAway', { count: stopsAway }) : null;
}

export type ArrivalText = { main: string; stops: string | null; full: string };

/** Main line + stops line + both joined with the language's separator. */
export function describeArrival(t: TFunction, arrival: Pick<Arrival, 'eta_seconds' | 'stops_away'>): ArrivalText {
  const stops = formatStopsAway(t, arrival.stops_away);
  let main: string;
  if (arrival.eta_seconds != null) main = formatEta(t, arrival.eta_seconds);
  else if (stops) return { main: stops, stops: null, full: stops };
  else main = t('arrival.unknown');
  return { main, stops, full: stops ? `${main}${t('common.separator')}${stops}` : main };
}

/** "3분 후 · 2정거장 전" / "Arriving in 3 min · 2 stops away" / "곧 도착" / "도착 정보 없음". */
export function formatArrival(t: TFunction, arrival: Pick<Arrival, 'eta_seconds' | 'stops_away'>): string {
  return describeArrival(t, arrival).full;
}
