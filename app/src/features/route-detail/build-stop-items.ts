import type { Bus, Stop } from '@/api/types';

export type StopItem =
  | { type: 'stop'; key: string; stop: Stop; buses: Bus[]; busKey: string; isFirst: boolean; isLast: boolean }
  | { type: 'turning'; key: string; afterSeq: number };

/** Content key of the buses at one stop: rows re-render only when it changes (NFR-04). */
export function busesKey(buses: Bus[]): string {
  return buses
    .map((b) => [b.vehicle_id, b.at_stop ? 1 : 0, b.plate_no ?? '', b.congestion, b.low_floor ? 1 : 0, b.is_last_bus ? 1 : 0].join(':'))
    .join('|');
}

export function groupBusesBySeq(buses: Bus[]): Map<number, Bus[]> {
  const map = new Map<number, Bus[]>();
  for (const bus of buses) {
    const list = map.get(bus.stop_seq);
    if (list) list.push(bus);
    else map.set(bus.stop_seq, [bus]);
  }
  return map;
}

/** Stop rows in seq order, plus a "turnaround" divider row after the turning stop (AC-02-7). */
export function buildStopItems(stops: Stop[], buses: Bus[]): StopItem[] {
  const bySeq = groupBusesBySeq(buses);
  const items: StopItem[] = [];
  stops.forEach((stop, index) => {
    const here = bySeq.get(stop.seq) ?? [];
    items.push({
      type: 'stop',
      key: `s-${stop.seq}`,
      stop,
      buses: here,
      busKey: busesKey(here),
      isFirst: index === 0,
      isLast: index === stops.length - 1,
    });
    if (stop.is_turning_point && index < stops.length - 1) {
      items.push({ type: 'turning', key: `t-${stop.seq}`, afterSeq: stop.seq });
    }
  });
  return items;
}

/** Index of the row to scroll to for a deep link (?stop=&seq=): seq wins, else the stop's first seq. */
export function findStopIndex(items: StopItem[], stopId: string | null, seq: number | null): number {
  if (seq !== null) {
    const i = items.findIndex((it) => it.type === 'stop' && it.stop.seq === seq && (stopId === null || it.stop.id === stopId));
    if (i >= 0) return i;
  }
  if (stopId !== null) return items.findIndex((it) => it.type === 'stop' && it.stop.id === stopId);
  return -1;
}

/** Last 4 characters of a plate (03 §6-1). */
export function plateTail(plate: string | null): string | null {
  return plate ? plate.slice(-4) : null;
}
