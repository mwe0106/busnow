import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import { listAlerts } from '@/api/alerts';
import { queryKeys } from '@/api/query-keys';
import { POLL_INTERVAL_MS } from '@/constants/config';
import { getDeviceId } from '@/lib/device-id';
import { useRealtimeActive } from '@/lib/use-realtime-active';

import { useLocalAlerts } from './alerts-store';
import { syncWithServer } from './alert-service';

/**
 * Keeps local alerts in step with the server while S01 or S03 is shown (02 §6): every 15 s when the
 * screen is active, online and the device has at least one alert; immediately when that becomes true
 * (foreground return, reconnect, focus).
 */
export function useAlertSync(): void {
  const { t } = useTranslation();
  const { active } = useRealtimeActive();
  const hasAlerts = useLocalAlerts().length > 0;
  const enabled = active && hasAlerts;
  useQuery({
    queryKey: queryKeys.alerts('device'),
    queryFn: async ({ signal }) => {
      const deviceId = await getDeviceId();
      const list = await listAlerts(deviceId, signal);
      await syncWithServer(t, list.alerts);
      return list.fetched_at;
    },
    enabled,
    staleTime: 0,
    refetchInterval: enabled ? POLL_INTERVAL_MS : false,
    refetchIntervalInBackground: false,
  });
}
