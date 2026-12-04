import { FlashList } from '@shopify/flash-list';
import { type Href, Stack, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ApiError } from '@/api/client';
import type { RouteSummary, StopSummary } from '@/api/types';
import { StatusBanner } from '@/components/banner';
import { Button } from '@/components/button';
import { DemoBadge } from '@/components/demo-badge';
import { HeaderIconButton } from '@/components/header-icon-button';
import { RouteRow } from '@/components/route-row';
import { SegmentedTabs } from '@/components/segmented';
import { useSnackbar } from '@/components/snackbar';
import { StopSearchRow } from '@/components/stop-search-row';
import { AppText } from '@/components/text';
import { Spacing, usePalette } from '@/constants/theme';
import { exampleStopName } from '@/i18n';
import { stopBoardHref, stopHref } from '@/lib/route-params';
import { useOnlineStatus } from '@/lib/use-online-status';
import { AlertCard } from '@/features/alerts/alert-card';
import { cancelAlert } from '@/features/alerts/alert-service';
import { type LocalAlert, useLocalAlerts } from '@/features/alerts/alerts-store';
import { useAlertSync } from '@/features/alerts/use-alert-sync';
import { useReconnectedNotice } from '@/features/app/use-reconnected-notice';
import { useFavoriteStops } from '@/features/favorites/favorite-stops-store';
import { useFavorites } from '@/features/favorites/favorites-store';
import { recentStopActions, useRecentStops } from '@/features/favorites/recent-stops-store';
import { recentActions, useRecent } from '@/features/favorites/recent-store';

import { buildHomeItems, buildStopHomeItems, type HomeItem } from './home-items';
import { RouteSearchBody } from './route-search-body';
import { SearchBar, type SearchMessage } from './search-bar';
import { type SearchTab, setSearchTab, useSearchTab } from './search-tab-store';
import { StopSearchBody } from './stop-search-body';
import { useSearchQuery } from './use-search-query';
import { useStopSearchQuery } from './use-stop-search-query';

export { buildHomeItems } from './home-items';

/**
 * S01 home / search (01 SC-01·SC-08, 03 §4 S01·§10-1). The `노선 | 정류장` tab decides what is
 * searched (D6); both input hooks follow the same text, only the selected tab's query is requested,
 * so switching tabs (or a cross-hint button) searches at once without another debounce.
 */
export function SearchScreen() {
  const { t } = useTranslation();
  const palette = usePalette();
  const router = useRouter();
  const snackbar = useSnackbar();
  const online = useOnlineStatus();
  const tab = useSearchTab();
  const [input, setInput] = useState('');
  const routeInput = useSearchQuery(input);
  const stopInput = useStopSearchQuery(input);
  const [focusToken, setFocusToken] = useState(0);
  const alerts = useLocalAlerts();
  const favorites = useFavorites();
  const recent = useRecent();
  const favoriteStops = useFavoriteStops();
  const recentStops = useRecentStops();
  const [cancelling, setCancelling] = useState<string | null>(null);
  useAlertSync();
  useReconnectedNotice();

  const changeTab = useCallback((next: SearchTab) => setSearchTab(next), []);
  const cross = useCallback((next: SearchTab) => {
    setSearchTab(next);
    setFocusToken((n) => n + 1);
  }, []);

  const openRoute = useCallback((route: RouteSummary) => router.push(`/routes/${route.id}` as Href), [router]);
  const openStop = useCallback((stop: StopSummary) => router.push(stopBoardHref(stop.id, stop.ars_id) as Href), [router]);
  const deleteRecent = useCallback(
    (route: RouteSummary) => {
      recentActions.remove(route.id);
      snackbar.show(t('home.recentDeleted'));
    },
    [snackbar, t],
  );
  const deleteRecentStop = useCallback(
    (stop: StopSummary) => {
      recentStopActions.remove(stop.id);
      snackbar.show(t('homeStops.recentDeleted'));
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

  const homeItems = useMemo(
    () =>
      tab === 'routes'
        ? buildHomeItems(t, alerts, favorites, recent)
        : buildStopHomeItems(t, alerts, favoriteStops, recentStops),
    [tab, t, alerts, favorites, recent, favoriteStops, recentStops],
  );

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
                testID={item.clearAll === 'routes' ? 'recent-clear-all' : 'recent-stops-clear-all'}
                variant="text"
                label={t('home.recentClearAll')}
                onPress={() => {
                  if (item.clearAll === 'routes') {
                    recentActions.clear();
                    snackbar.show(t('home.recentCleared'));
                  } else {
                    recentStopActions.clear();
                    snackbar.show(t('homeStops.recentCleared'));
                  }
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
      case 'stop':
        return (
          <StopSearchRow
            stop={item.stop}
            gone={item.gone}
            onPress={openStop}
            onDelete={item.deletable ? deleteRecentStop : undefined}
            testID={`stop-row-${item.stop.id}`}
          />
        );
    }
  };

  const home = (
    <FlashList
      key={`home-${tab}`}
      data={homeItems}
      keyExtractor={(item) => item.key}
      getItemType={(item) => item.type}
      renderItem={renderHomeItem}
      keyboardShouldPersistTaps="handled"
    />
  );

  let message: SearchMessage | null = null;
  let body: React.ReactNode;
  if (tab === 'routes') {
    if (routeInput.invalid) message = { tone: 'error', text: t('search.invalidChars') };
    body = !routeInput.query ? (
      home
    ) : (
      <RouteSearchBody
        query={routeInput.query}
        online={online}
        onOpen={openRoute}
        onCrossToStops={() => cross('stops')}
        focusToken={focusToken}
      />
    );
  } else {
    const check = stopInput.check;
    message =
      check.kind === 'empty'
        ? { tone: 'helper', text: t('stopSearch.helper', { name: exampleStopName() }) }
        : check.kind === 'arsShort'
          ? { tone: 'info', text: t('stopSearch.arsLength') }
          : check.kind === 'arsLong'
            ? { tone: 'error', text: t('stopSearch.arsLength') }
            : check.kind === 'nameShort'
              ? { tone: 'info', text: t('stopSearch.minLength') }
              : check.kind === 'invalid'
                ? { tone: 'error', text: t('stopSearch.invalidChars') }
                : null;
    body =
      check.kind === 'empty' ? (
        home
      ) : (
        <StopSearchBody
          check={check}
          query={stopInput.query}
          online={online}
          onOpen={openStop}
          onCrossToRoutes={() => cross('routes')}
          focusToken={focusToken}
        />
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
      <View style={styles.tabs}>
        <SegmentedTabs<SearchTab>
          value={tab}
          onChange={changeTab}
          options={[
            { value: 'routes', label: t('tabs.routes'), a11yLabel: t('tabs.routesA11y'), testID: 'tab-routes' },
            { value: 'stops', label: t('tabs.stops'), a11yLabel: t('tabs.stopsA11y'), testID: 'tab-stops' },
          ]}
        />
      </View>
      <SearchBar
        value={input}
        onChange={setInput}
        placeholder={tab === 'routes' ? t('search.placeholder') : t('stopSearch.placeholder')}
        label={tab === 'routes' ? t('search.label') : t('stopSearch.label')}
        autoCapitalize={tab === 'routes' ? 'characters' : 'none'}
        message={message}
      />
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
  tabs: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.lg },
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
  source: { textAlign: 'center', paddingVertical: Spacing.sm, paddingHorizontal: Spacing.lg },
});
