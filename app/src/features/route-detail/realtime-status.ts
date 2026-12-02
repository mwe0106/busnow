import type { ServiceStatus } from '@/api/types';
import type { BannerKind } from '@/components/banner';
import { STALE_AFTER_MS } from '@/constants/config';

/**
 * One banner at a time, priority offline > refresh failed > service ended (03 §3-5). "Refresh failed"
 * = data exists but the latest refresh errored (01 EX-03, AC-07-8; 05 §14 F2).
 */
export function pickBanner(input: {
  online: boolean;
  hasData: boolean;
  refreshFailed: boolean;
  serviceStatus: ServiceStatus | null | undefined;
}): BannerKind | null {
  if (!input.online && input.hasData) return 'offline';
  if (input.refreshFailed && input.hasData) return 'refreshFailed';
  if (input.serviceStatus === 'ended') return 'serviceEnded';
  return null;
}

/** Bus icons/markers switch to the hollow "outdated" style (03 §6-4); text is never faded. */
export function isStale(input: { online: boolean; refreshFailed: boolean }): boolean {
  return !input.online || input.refreshFailed;
}

/** Last success older than 45 s → time text in warning color (03 §6-3). */
export function isOld(dataUpdatedAt: number, nowMs: number): boolean {
  return dataUpdatedAt > 0 && nowMs - dataUpdatedAt > STALE_AFTER_MS;
}
