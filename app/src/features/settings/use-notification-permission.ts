import { useEffect, useState } from 'react';

import { getPermissionStatus, type PermissionStatus } from '@/features/alerts/notifications';
import { useAppActive } from '@/lib/use-app-active';

/** OS notification permission, re-read whenever the app returns to the foreground (03 §4 S04). */
export function useNotificationPermission(): PermissionStatus | null {
  const appActive = useAppActive();
  const [status, setStatus] = useState<PermissionStatus | null>(null);
  useEffect(() => {
    if (!appActive) return;
    let alive = true;
    void getPermissionStatus().then((s) => alive && setStatus(s));
    return () => {
      alive = false;
    };
  }, [appActive]);
  return status;
}
