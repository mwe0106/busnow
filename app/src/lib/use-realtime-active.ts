import { useIsScreenActive } from './use-is-screen-active';
import { useOnlineStatus } from './use-online-status';

/** Polling may run: screen focused, app in the foreground and not offline (NFR-01, FR-18). */
export function useRealtimeActive(): { active: boolean; online: boolean } {
  const screenActive = useIsScreenActive();
  const online = useOnlineStatus();
  return { active: screenActive && online, online };
}
