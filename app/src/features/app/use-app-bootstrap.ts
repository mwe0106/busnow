import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { restoreLanguage } from '@/i18n';
import { now } from '@/lib/clock';
import { rescheduleForLanguage } from '@/features/alerts/alert-service';
import { alertsActions, alertsStore, cleanupAlerts } from '@/features/alerts/alerts-store';
import { configureNotifications } from '@/features/alerts/notifications';
import { favoritesStore } from '@/features/favorites/favorites-store';
import { recentStore } from '@/features/favorites/recent-store';
import { favoriteStopsStore } from '@/features/favorites/favorite-stops-store';
import { recentStopsStore } from '@/features/favorites/recent-stops-store';
import { searchTabStore } from '@/features/search/search-tab-store';

/**
 * Startup: restore language and local lists (shown without the server — NFR-05), drop finished
 * alerts (02 §6), set up notifications. On a language change, pending notifications are
 * re-scheduled with text in the new language (SC-06 step 5).
 */
export function useAppBootstrap(): void {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const ready = useRef(false);

  useEffect(() => {
    void (async () => {
      await Promise.all([
        restoreLanguage(),
        favoritesStore.hydrate(),
        recentStore.hydrate(),
        favoriteStopsStore.hydrate(),
        recentStopsStore.hydrate(),
        searchTabStore.hydrate(),
      ]);
      const alerts = await alertsStore.hydrate();
      alertsActions.replaceAll(cleanupAlerts(alerts, now()));
      ready.current = true;
    })();
  }, []);

  useEffect(() => {
    void configureNotifications(t('alert.channelName')).catch(() => undefined);
    if (ready.current) void rescheduleForLanguage(t).catch(() => undefined);
  }, [language, t]);
}
