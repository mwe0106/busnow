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
 * Keeps local alerts in step with the server while S01, S03 (or S08 with `when`) is shown (02 §6): every 15 s when the
 * screen is active, online and the device has at least one alert; immediately when that becomes true
 * (foreground return, reconnect, focus).
 */
export function useAlertSync(options: { when?: boolean } = {}): void {
  const { t } = useTranslation();
  const { active } = useRealtimeActive();
  const hasAlerts = useLocalAlerts().length > 0;
  // S08 joins only while its stop has an active local alert (01 A25); S01·S03 omit `when`.
  const enabled = active && hasAlerts && (options.when ?? true);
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
