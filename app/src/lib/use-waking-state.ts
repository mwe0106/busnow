import { useEffect, useState } from 'react';

import { WAKING_GIVE_UP_MS, WAKING_SHOW_AFTER_MS } from '@/constants/config';

export type WakingPhase = 'idle' | 'waking' | 'gaveUp';

/**
 * How long a first request (no data yet) has been waiting: < 3 s idle (skeleton), then "waking the
 * server", and after 60 s give up (FR-19, AC-07-4·07-5). Restarts when `waiting` turns on again or
 * `resetKey` changes (e.g. a retry).
 */
export function useWakingState(waiting: boolean, resetKey: unknown = 0): WakingPhase {
  const key = waiting ? String(resetKey) : null;
  const [state, setState] = useState<{ key: string | null; phase: WakingPhase }>({ key: null, phase: 'idle' });
  useEffect(() => {
    if (key === null) return;
    const show = setTimeout(() => setState({ key, phase: 'waking' }), WAKING_SHOW_AFTER_MS);
    const giveUp = setTimeout(() => setState({ key, phase: 'gaveUp' }), WAKING_GIVE_UP_MS);
    return () => {
      clearTimeout(show);
      clearTimeout(giveUp);
    };
  }, [key]);
  return key !== null && state.key === key ? state.phase : 'idle';
}
