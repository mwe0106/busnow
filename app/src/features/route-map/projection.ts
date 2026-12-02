/**
 * Simple route-map projection (03 §5-1): equirectangular with cos(φ) correction, same scale on both
 * axes, centered, north up. Pure functions — tested without rendering.
 */
import type { Bus, LatLng, Stop } from '@/api/types';

export type Bounds = { latMin: number; latMax: number; lngMin: number; lngMax: number };
export type Point = { x: number; y: number };
export type Size = { width: number; height: number };

export const MAP_PADDING = 36;

export function computeBounds(points: readonly (LatLng | null | undefined)[]): Bounds | null {
  let b: Bounds | null = null;
  for (const p of points) {
    if (!p || !Number.isFinite(p.lat) || !Number.isFinite(p.lng)) continue;
    b = b
      ? {
          latMin: Math.min(b.latMin, p.lat),
          latMax: Math.max(b.latMax, p.lat),
          lngMin: Math.min(b.lngMin, p.lng),
          lngMax: Math.max(b.lngMax, p.lng),
        }
      : { latMin: p.lat, latMax: p.lat, lngMin: p.lng, lngMax: p.lng };
  }
  return b;
}

export type Projector = (p: LatLng) => Point;

export function makeProjector(bounds: Bounds, size: Size, padding = MAP_PADDING): Projector {
  const cos = Math.cos((((bounds.latMin + bounds.latMax) / 2) * Math.PI) / 180);
  const bw = (bounds.lngMax - bounds.lngMin) * cos;
  const bh = bounds.latMax - bounds.latMin;
  const availW = Math.max(size.width - 2 * padding, 1);
  const availH = Math.max(size.height - 2 * padding, 1);
  const scale = Math.min(bw > 0 ? availW / bw : Infinity, bh > 0 ? availH / bh : Infinity);
  const s = Number.isFinite(scale) ? scale : 1;
  const offsetX = padding + (availW - bw * s) / 2;
  const offsetY = padding + (availH - bh * s) / 2;
  return (p) => ({ x: offsetX + (p.lng - bounds.lngMin) * cos * s, y: offsetY + (bounds.latMax - p.lat) * s });
}

/** Where a bus is drawn (03 §5-3): at its stop when stopped or without a position; null if unknown. */
export function busLatLng(bus: Bus, stops: readonly Stop[]): LatLng | null {
  const stop = stops.find((s) => s.seq === bus.stop_seq);
  if (bus.at_stop && stop?.position) return stop.position;
  if (bus.position) return bus.position;
  return stop?.position ?? null;
}

/** Nearest stop within `radius` px of a tap (03 §5-4: effectively a 48 dp target). */
export function nearestStop(
  stops: readonly { stop: Stop; point: Point }[],
  tap: Point,
  radius = 24,
): Stop | null {
  let best: Stop | null = null;
  let bestD = radius * radius;
  for (const { stop, point } of stops) {
    const d = (point.x - tap.x) ** 2 + (point.y - tap.y) ** 2;
    if (d <= bestD) {
      bestD = d;
      best = stop;
    }
  }
  return best;
}

/** A map needs at least two located points. */
export function canDrawMap(path: readonly LatLng[], stops: readonly Stop[]): boolean {
  const located = stops.filter((s) => s.position).length;
  return path.length >= 2 || located >= 2;
}
