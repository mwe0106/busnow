import { useLocalSearchParams } from 'expo-router';

import { StopBoardScreen } from '@/features/stop-board/stop-board-screen';

export default function StopBoardRoute() {
  const params = useLocalSearchParams<{ stopId: string; ars?: string }>();
  return <StopBoardScreen params={params} />;
}
