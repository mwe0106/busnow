import { FlashList } from '@shopify/flash-list';
import type { TFunction } from 'i18next';
import { type Href, Stack, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ApiError } from '@/api/client';
import { useRouteSearch } from '@/api/queries';
import type { RouteSummary } from '@/api/types';
import { StatusBanner } from '@/components/banner';
import { Button } from '@/components/button';
import { DemoBadge } from '@/components/demo-badge';
import { HeaderIconButton } from '@/components/header-icon-button';
import { RouteRow } from '@/components/route-row';
import { useSnackbar } from '@/components/snackbar';
import { StateView } from '@/components/state-view';
import { AppText } from '@/components/text';
import { Spacing, usePalette } from '@/constants/theme';
import { stopHref } from '@/lib/route-params';
import { useOnlineStatus } from '@/lib/use-online-status';
import { useWakingState } from '@/lib/use-waking-state';
import { AlertCard } from '@/features/alerts/alert-card';
import { cancelAlert } from '@/features/alerts/alert-service';
import { type LocalAlert, useLocalAlerts } from '@/features/alerts/alerts-store';
import { useAlertSync } from '@/features/alerts/use-alert-sync';
import { useReconnectedNotice } from '@/features/app/use-reconnected-notice';
import { type FavoriteItem, useFavorites } from '@/features/favorites/favorites-store';
import { recentActions, type RecentItem, useRecent } from '@/features/favorites/recent-store';

import { SearchBar } from './search-bar';
import { useSearchQuery } from './use-search-query';

type HomeItem =
  | { type: 'header'; key: string; title: string; testID: string; live?: boolean; clearAll?: boolean }
  | { type: 'note'; key: string; text: string }
  | { type: 'alert'; key: string; item: LocalAlert }
  | { type: 'route'; key: string; route: RouteSummary; stale?: boolean; deletable?: boolean };

/** Home sections before typing (03 §4 S01): alerts, favorites, recent — all local, no server needed. */
export function buildHomeItems(
  t: TFunction,
  alerts: LocalAlert[],
  favorites: FavoriteItem[],
  recent: RecentItem[],
): HomeItem[] {
  const items: HomeItem[] = [];
  if (alerts.length > 0) {
    items.push({ type: 'header', key: 'h-alerts', title: t('home.alertsTitle'), testID: 'alerts-section' });
    alerts.forEach((a) => items.push({ type: 'alert', key: `a-${a.alert.id}`, item: a }));
  }
  if (favorites.length === 0 && recent.length === 0) {
    if (alerts.length === 0) items.push({ type: 'note', key: 'first-run', text: t('search.firstRun') });
    return items;
  }
  items.push({ type: 'header', key: 'h-fav', title: t('home.favoritesTitle'), testID: 'favorites-section' });
  if (favorites.length === 0) items.push({ type: 'note', key: 'fav-empty', text: t('home.favoritesEmpty') });
  favorites.forEach((f) =>
    items.push({ type: 'route', key: `f-${f.route.id}`, route: f.route, stale: f.stale }),
  );
  if (recent.length > 0) {
    items.push({
      type: 'header',
      key: 'h-recent',
      title: t('home.recentTitle'),
      testID: 'recent-section',
      clearAll: true,
    });
    recent.forEach((r) => items.push({ type: 'route', key: `r-${r.route.id}`, route: r.route, deletable: true }));
  }
  return items;
}

export function SearchScreen() {
  const { t } = useTranslation();
  const palette = usePalette();
  const router = useRouter();
  const snackbar = useSnackbar();
  const online = useOnlineStatus();
  const [input, setInput] = useState('');
  const { query, invalid } = useSearchQuery(input);
  const search = useRouteSearch(query);
  const waiting = query.length > 0 && search.isPending && search.fetchStatus === 'fetching';
  const waking = useWakingState(waiting, `${query}-${search.errorUpdateCount}`);
  const alerts = useLocalAlerts();
  const favorites = useFavorites();
  const recent = useRecent();
  const [cancelling, setCancelling] = useState<string | null>(null);
  useAlertSync();
  useReconnectedNotice();

  const openRoute = useCallback(
    (route: RouteSummary) => router.push(`/routes/${route.id}` as Href),
    [router],
  );
  const deleteRecent = useCallback(
    (route: RouteSummary) => {
      recentActions.remove(route.id);
      snackbar.show(t('home.recentDeleted'));
    },
    [snackbar, t],
  );
  const onCancelAlert = useCallback(
    async (item: LocalAlert) => {
      setCancelling(item.alert.id);
      try {
        await cancelAlert(item);
        snackbar.show(t('alert.cancelled'));
      } catch (error) {
        snackbar.show(t(`error.${error instanceof ApiError ? error.code : 'UNKNOWN'}`));
      } finally {
        setCancelling(null);
      }
    },
    [snackbar, t],
  );

  const homeItems = useMemo(() => buildHomeItems(t, alerts, favorites, recent), [t, alerts, favorites, recent]);

  const renderHomeItem = ({ item }: { item: HomeItem }) => {
    switch (item.type) {
      case 'header':
        return (
          <View style={styles.sectionHeader} testID={item.testID}>
            <AppText variant="titleMedium" accessibilityRole="header" style={styles.flex}>
              {item.title}
            </AppText>
            {item.clearAll ? (
              <Button
                testID="recent-clear-all"
                variant="text"
                label={t('home.recentClearAll')}
                onPress={() => {
                  recentActions.clear();
                  snackbar.show(t('home.recentCleared'));
                }}
              />
            ) : null}
          </View>
        );
      case 'note':
        return (
          <AppText
            variant="bodyMedium"
            color="textSecondary"
            style={styles.note}
            testID={item.key === 'first-run' ? 'state-empty' : undefined}>
            {item.text}
          </AppText>
        );
      case 'alert':
        return (
          <View style={styles.cardWrap}>
            <AlertCard
              item={item.item}
              cancelling={cancelling === item.item.alert.id}
              onPress={() =>
                router.push(stopHref(item.item.alert.route_id, item.item.alert.stop_id, item.item.alert.stop_seq) as Href)
              }
              onCancel={() => void onCancelAlert(item.item)}
            />
          </View>
        );
      case 'route':
        return (
          <RouteRow
            route={item.route}
            stale={item.stale}
            onPress={openRoute}
            onDelete={item.deletable ? deleteRecent : undefined}
            testID={`route-row-${item.route.id}`}
          />
        );
    }
  };

  let body: React.ReactNode;
  if (!query) {
    body = (
      <FlashList
        data={homeItems}
        keyExtractor={(item) => item.key}
        getItemType={(item) => item.type}
        renderItem={renderHomeItem}
        keyboardShouldPersistTaps="handled"
      />
    );
  } else if (search.isPending) {
    if (!online) body = <StateView kind="offline" onRetry={() => void search.refetch()} />;
    else if (waking === 'gaveUp')
      body = <StateView kind="error" error={new ApiError('TIMEOUT', 'gave up')} onRetry={() => void search.refetch()} />;
    else if (waking === 'waking') body = <StateView kind="waking" />;
    else body = <StateView kind="skeleton" rows={4} />;
  } else if (search.isError) {
    body = !online ? (
      <StateView kind="offline" onRetry={() => void search.refetch()} />
    ) : (
      <StateView kind="error" error={search.error} onRetry={() => void search.refetch()} />
    );
  } else if (search.data.length === 0) {
    body = (
      <StateView kind="empty" announce title={t('search.empty', { query })} description={t('search.emptyExample')} />
    );
  } else {
    body = (
      <View style={styles.flex} testID="search-results">
        <AppText variant="titleMedium" style={styles.resultCount} accessibilityLiveRegion="polite">
          {t('search.resultCount', { count: search.data.length })}
        </AppText>
        <FlashList
          data={search.data}
          keyExtractor={(route) => route.id}
          renderItem={({ item }) => <RouteRow route={item} onPress={openRoute} />}
          keyboardShouldPersistTaps="handled"
        />
      </View>
    );
  }

  return (
    <SafeAreaView edges={['bottom']} style={[styles.screen, { backgroundColor: palette.background }]}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <HeaderIconButton
              testID="settings-button"
              icon="settings"
              label={t('search.settings')}
              onPress={() => router.push('/settings' as Href)}
            />
          ),
        }}
      />
      {!online ? <StatusBanner kind="offline" /> : null}
      <SearchBar value={input} onChange={setInput} invalid={invalid} />
      <View style={styles.badgeRow}>
        <DemoBadge />
      </View>
      <View style={styles.flex}>{body}</View>
      <AppText variant="bodySmall" color="textSecondary" style={styles.source}>
        {t('source')}
      </AppText>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  badgeRow: { paddingHorizontal: Spacing.lg },
  sectionHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.xl,
    paddingBottom: Spacing.xs,
    gap: Spacing.sm,
  },
  note: { paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md },
  cardWrap: { paddingHorizontal: Spacing.lg, paddingVertical: Spacing.xs },
  resultCount: { paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm },
  source: { textAlign: 'center', paddingVertical: Spacing.sm, paddingHorizontal: Spacing.lg },
});
