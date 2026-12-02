import { Stack, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { StateView } from '@/components/state-view';

/** Placeholder until the stop list + live positions land (next step in the plan). */
export default function RouteScreen() {
  const { t } = useTranslation();
  const { name } = useLocalSearchParams<{ routeId: string; name?: string }>();
  return (
    <>
      <Stack.Screen options={{ title: name ?? t('route.title') }} />
      <StateView kind="message" text={t('route.comingSoon')} />
    </>
  );
}
