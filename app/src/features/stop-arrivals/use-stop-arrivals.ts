import { useStopArrivalsQuery } from '@/api/queries';
import { useRealtimeActive } from '@/lib/use-realtime-active';

/** S03 arrivals, polled every 15 s only while the screen is active and online (FR-07). */
export function useStopArrivals(routeId: string | null, stopId: string | null, seq: number | null) {
  const { active, online } = useRealtimeActive();
  const query = useStopArrivalsQuery(routeId, stopId, seq, active);
  return { ...query, online, active };
}
