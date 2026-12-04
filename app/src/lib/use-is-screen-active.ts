import { useIsFocused } from 'expo-router';

import { useAppActive } from './use-app-active';

/** The screen is focused AND the app is in the foreground (NFR-01). The one hook tests mock. */
export function useIsScreenActive(): boolean {
  const focused = useIsFocused();
  const appActive = useAppActive();
  return focused && appActive;
}
