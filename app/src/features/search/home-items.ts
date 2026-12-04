/**
 * Home sections before typing (03 §4 S01, §10-1): alerts (both tabs), then the selected tab's
 * favorites and recent list. All local — no server request (NFR-05, NFR-23, D9).
 */
import type { TFunction } from 'i18next';

import type { RouteSummary, StopSummary } from '@/api/types';
import type { LocalAlert } from '@/features/alerts/alerts-store';
import type { FavoriteItem } from '@/features/favorites/favorites-store';
import type { FavoriteStopItem } from '@/features/favorites/favorite-stops-store';
import type { RecentItem } from '@/features/favorites/recent-store';
import type { RecentStopItem } from '@/features/favorites/recent-stops-store';

export type HomeItem =
  | { type: 'header'; key: string; title: string; testID: string; clearAll?: 'routes' | 'stops' }
  | { type: 'note'; key: string; text: string }
  | { type: 'alert'; key: string; item: LocalAlert }
  | { type: 'route'; key: string; route: RouteSummary; stale?: boolean; deletable?: boolean }
  | { type: 'stop'; key: string; stop: StopSummary; gone?: boolean; deletable?: boolean };

function alertItems(t: TFunction, alerts: LocalAlert[]): HomeItem[] {
  if (alerts.length === 0) return [];
  return [
    { type: 'header', key: 'h-alerts', title: t('home.alertsTitle'), testID: 'alerts-section' },
    ...alerts.map((a): HomeItem => ({ type: 'alert', key: `a-${a.alert.id}`, item: a })),
  ];
}

export function buildHomeItems(
  t: TFunction,
  alerts: LocalAlert[],
  favorites: FavoriteItem[],
  recent: RecentItem[],
): HomeItem[] {
  const items = alertItems(t, alerts);
  if (favorites.length === 0 && recent.length === 0) {
    if (alerts.length === 0) items.push({ type: 'note', key: 'first-run', text: t('search.firstRun') });
    return items;
  }
  items.push({ type: 'header', key: 'h-fav', title: t('home.favoritesTitle'), testID: 'favorites-section' });
  if (favorites.length === 0) items.push({ type: 'note', key: 'fav-empty', text: t('home.favoritesEmpty') });
  favorites.forEach((f) => items.push({ type: 'route', key: `f-${f.route.id}`, route: f.route, stale: f.stale }));
  if (recent.length > 0) {
    items.push({ type: 'header', key: 'h-recent', title: t('home.recentTitle'), testID: 'recent-section', clearAll: 'routes' });
    recent.forEach((r) => items.push({ type: 'route', key: `r-${r.route.id}`, route: r.route, deletable: true }));
  }
  return items;
}

export function buildStopHomeItems(
  t: TFunction,
  alerts: LocalAlert[],
  favorites: FavoriteStopItem[],
  recent: RecentStopItem[],
): HomeItem[] {
  const items = alertItems(t, alerts);
  if (favorites.length === 0 && recent.length === 0) {
    if (alerts.length === 0) items.push({ type: 'note', key: 'first-run', text: t('stopSearch.firstRun') });
    return items;
  }
  items.push({
    type: 'header',
    key: 'h-fav-stops',
    title: t('homeStops.favoritesTitle'),
    testID: 'favorite-stops-section',
  });
  if (favorites.length === 0) items.push({ type: 'note', key: 'fav-stops-empty', text: t('homeStops.favoritesEmpty') });
  favorites.forEach((f) => items.push({ type: 'stop', key: `fs-${f.stop.id}`, stop: f.stop, gone: f.stale }));
  if (recent.length > 0) {
    items.push({
      type: 'header',
      key: 'h-recent-stops',
      title: t('homeStops.recentTitle'),
      testID: 'recent-stops-section',
      clearAll: 'stops',
    });
    recent.forEach((r) => items.push({ type: 'stop', key: `rs-${r.stop.id}`, stop: r.stop, deletable: true }));
  }
  return items;
}
