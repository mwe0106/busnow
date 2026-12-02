import { useState } from 'react';

import { SEARCH_DEBOUNCE_MS } from '@/constants/config';
import { checkSearchInput } from '@/constants/validation';
import { useDebouncedValue } from '@/lib/use-debounced-value';

/**
 * Raw input → the query to search (FR-01, EX-07). Blank → '' (no request, hint stays). Disallowed
 * characters → `invalid` and the previous query is kept (no request). Valid → debounced 300 ms.
 */
export function useSearchQuery(input: string): { query: string; invalid: boolean } {
  const check = checkSearchInput(input);
  const target = check.kind === 'ok' ? check.query : check.kind === 'empty' ? '' : null;
  const [lastValid, setLastValid] = useState('');
  // Remember the last valid value (state derived from props during render — no effect needed).
  if (target !== null && target !== lastValid) setLastValid(target);
  const query = useDebouncedValue(target ?? lastValid, SEARCH_DEBOUNCE_MS);
  return { query: target === '' ? '' : query, invalid: check.kind === 'invalid' };
}
