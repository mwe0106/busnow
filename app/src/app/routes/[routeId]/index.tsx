import { useLocalSearchParams } from 'expo-router';

import { RouteDetailScreen } from '@/features/route-detail/route-detail-screen';

export default function RouteRoute() {
  const params = useLocalSearchParams<{ routeId: string; stop?: string; seq?: string }>();
  return <RouteDetailScreen params={params} />;
}
