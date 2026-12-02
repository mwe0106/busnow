import type { TFunction } from 'i18next';

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

const pad = (n: number) => String(n).padStart(2, '0');

/** Hour/minute/second in KST (UTC+9, no DST) of an ISO timestamp; null if unparsable. */
export function kstParts(iso: string | null | undefined): { h: number; m: number; s: number } | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return null;
  const d = new Date(ms + KST_OFFSET_MS);
  return { h: d.getUTCHours(), m: d.getUTCMinutes(), s: d.getUTCSeconds() };
}

/** "08:12:30" (or "08:12" without seconds), 24-hour KST. Empty string if unparsable. */
export function formatKstTime(iso: string | null | undefined, withSeconds = true): string {
  const p = kstParts(iso);
  if (!p) return '';
  return withSeconds ? `${pad(p.h)}:${pad(p.m)}:${pad(p.s)}` : `${pad(p.h)}:${pad(p.m)}`;
}

/** Screen-reader time: "8시 12분 30초" / "8:12:30" / "8時12分30秒" / "8点12分30秒" (03 §3). */
export function formatTimeForA11y(t: TFunction, iso: string | null | undefined): string {
  const p = kstParts(iso);
  if (!p) return '';
  return t('a11y.time', { h: p.h, m: pad(p.m), s: pad(p.s) });
}

/** "HH:MM" from the API is already KST; validates and returns it, or null. */
export function normalizeHm(value: string | null | undefined): string | null {
  return value && /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : null;
}
