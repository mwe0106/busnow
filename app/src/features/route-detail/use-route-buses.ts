import { useRouteBusesQuery } from '@/api/queries';
import { useRealtimeActive } from '@/lib/use-realtime-active';

/**
 * Live bus positions for S02 (FR-07, NFR-01·02): polls every 15 s only while the screen is focused,
 * the app is in the foreground and the device is online. Unmount → TanStack Query aborts the request.
 */
export function useRouteBuses(routeId: string | null) {
  const { active, online } = useRealtimeActive();
  const query = useRouteBusesQuery(routeId, active);
  return { ...query, online, active };
}
