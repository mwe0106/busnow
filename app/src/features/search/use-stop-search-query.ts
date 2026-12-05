import { SEARCH_DEBOUNCE_MS } from '@/constants/config';
import { checkStopSearchInput, type StopSearchCheck } from '@/constants/validation';
import { useDebouncedValue } from '@/lib/use-debounced-value';

/**
 * Stop-tab input → what to request (FR-28, EX-14). Only `ok` input is requested, 300 ms after it
 * stops changing; anything else sends nothing. `check` describes the current input immediately.
 */
export function useStopSearchQuery(input: string): { check: StopSearchCheck; query: string } {
  const check = checkStopSearchInput(input);
  const target = check.kind === 'ok' ? check.query : '';
  const debounced = useDebouncedValue(target, SEARCH_DEBOUNCE_MS);
  return { check, query: target === '' ? '' : debounced };
}
