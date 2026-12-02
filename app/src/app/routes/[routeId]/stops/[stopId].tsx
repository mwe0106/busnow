import { useLocalSearchParams } from 'expo-router';

import { StopArrivalsScreen } from '@/features/stop-arrivals/stop-arrivals-screen';

export default function StopRoute() {
  const params = useLocalSearchParams<{ routeId: string; stopId: string; seq?: string }>();
  return <StopArrivalsScreen params={params} />;
}
