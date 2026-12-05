/**
 * Cross-tab suggestions (01 D6, FR-31): the tab decides the target, but input that clearly belongs
 * to the other tab gets a one-tap way over. Pure functions (tested).
 */
import { ARS_PATTERN, type StopSearchCheck } from '@/constants/validation';

/** Routes tab: a 5-digit number with no route result → "Find stop number 90001". */
export function routeTabCrossHint(query: string, resultCount: number | undefined): string | null {
  return resultCount === 0 && ARS_PATTERN.test(query) ? query : null;
}

/** Stops tab: 1–4 digits (no request) → "Find route 472". */
export function stopTabCrossHint(check: StopSearchCheck): string | null {
  return check.kind === 'arsShort' ? check.digits : null;
}
