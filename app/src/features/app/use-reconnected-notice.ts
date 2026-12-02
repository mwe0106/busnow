import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { useSnackbar } from '@/components/snackbar';
import { useIsScreenActive } from '@/lib/use-is-screen-active';
import { useOnlineStatus } from '@/lib/use-online-status';

/**
 * "다시 연결되었어요" once when the device comes back online (03 §6-3, 06 USA-09, 07 F-F01).
 * Called by S01·S02·S03; only the screen that is active at that moment shows it, so the home screen
 * kept under a detail screen in the stack does not show a second one. The snackbar announces it.
 */
export function useReconnectedNotice(): void {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const online = useOnlineStatus();
  const active = useIsScreenActive();
  const wasOffline = useRef(false);

  useEffect(() => {
    if (!online) {
      wasOffline.current = true;
      return;
    }
    if (!wasOffline.current) return;
    wasOffline.current = false;
    if (active) snackbar.show(t('status.reconnected'));
  }, [online, active, snackbar, t]);
}
