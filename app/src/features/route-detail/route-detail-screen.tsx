import { FlashList, type FlashListRef } from '@shopify/flash-list';
import { type Href, Stack, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RefreshControl, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ApiError } from '@/api/client';
import { useRouteDetail, useRoutePath } from '@/api/queries';
import { type Bus, type RouteSummary, safeServiceStatus, type Stop } from '@/api/types';
import { StatusBanner } from '@/components/banner';
import { LastUpdatedLine } from '@/components/last-updated';
import { SegmentedTabs } from '@/components/segmented';
import { useSnackbar } from '@/components/snackbar';
import { StateView } from '@/components/state-view';
import { Spacing, usePalette } from '@/constants/theme';
import { now } from '@/lib/clock';
import { parseRouteParams } from '@/lib/route-params';
import { formatKstTime, normalizeHm } from '@/lib/time-format';
import { useReducedMotion } from '@/lib/use-reduced-motion';
import { useWakingState } from '@/lib/use-waking-state';
import { findActiveAlert, useLocalAlerts } from '@/features/alerts/alerts-store';
import { useReconnectedNotice } from '@/features/app/use-reconnected-notice';
import { FavoriteToggle } from '@/features/favorites/favorite-toggle';
import { favoriteActions } from '@/features/favorites/favorites-store';
import { recentActions } from '@/features/favorites/recent-store';
import { RouteMapView } from '@/features/route-map/route-map-view';
import { canDrawMap } from '@/features/route-map/projection';
import { routeSnapshotOf, useRouteSnapshot } from '@/features/snapshots/route-snapshot';

import { buildStopItems, findStopIndex, type StopItem } from './build-stop-items';
import { BusSheet } from './bus-sheet';
import { isOld, isStale, pickBanner } from './realtime-status';
import { RouteInfoHeader } from './route-info-header';
import { StopRow, TurningDivider } from './stop-row';
import { useRouteBuses } from './use-route-buses';

type Mode = 'list' | 'map';
type RawParams = { routeId?: string | string[]; stop?: string | string[]; seq?: string | string[] };

/** S02 route detail: stops + live buses, list ⇄ map (01 SC-02, 03 §4 S02). */
export function RouteDetailScreen({ params: raw }: { params: RawParams }) {
  const { t } = useTranslation();
  const palette = usePalette();
  const router = useRouter();
  const snackbar = useSnackbar();
  const reducedMotion = useReducedMotion();
  useReconnectedNotice();
  const params = useMemo(() => parseRouteParams(raw), [raw]);
  const routeId = params?.routeId ?? null;

  // FL-01 (05 §17-3): buses start together with the detail, straight from the URL's routeId. They
  // are only held until the detail arrives; a failed detail (404 included) stops them.
  const detail = useRouteDetail(routeId);
  const detailFailed = detail.isError && !detail.data;
  const buses = useRouteBuses(detailFailed ? null : routeId);
  // FL-02 (05 §17-4): a known summary draws the header on the first frame.
  const snapshot = useRouteSnapshot(routeId);
  const [mode, setMode] = useState<Mode>('list');
  const path = useRoutePath(routeId, mode === 'map' && !!detail.data);
  const alerts = useLocalAlerts();
  const [highlightCleared, setHighlightCleared] = useState(false);
  const [sheetVehicle, setSheetVehicle] = useState<string | null>(null);
  const listRef = useRef<FlashListRef<StopItem>>(null);
  const scrolledFor = useRef<string | null>(null);

  const waiting = detail.isPending && detail.fetchStatus === 'fetching';
  const waking = useWakingState(waiting, detail.errorUpdateCount);

  // Recent + favorite snapshot follow a successful detail; 404 marks a favorite stale (EX-08).
  const route = detail.data?.route;
  const header = useMemo(() => (route ? routeSnapshotOf(route) : null), [route]);
  useEffect(() => {
    if (route) {
      recentActions.record(route);
      favoriteActions.updateSnapshot(route);
    }
  }, [route]);
  const notFound = detail.error instanceof ApiError && detail.error.code === 'NOT_FOUND';
  useEffect(() => {
    if (notFound && routeId) favoriteActions.markStale(routeId);
  }, [notFound, routeId]);

  const stops = useMemo(() => detail.data?.stops ?? [], [detail.data]);
  const busList = useMemo(() => buses.data?.buses ?? [], [buses.data]);
  const items = useMemo(() => buildStopItems(stops, busList), [stops, busList]);

  // Deep link ?stop=&seq= → scroll to the stop once and highlight it until the user scrolls or taps
  // another row (FR-14, AC-04-3, 03 §3-3).
  const targetIndex = useMemo(
    () => (params?.stopId || params?.seq ? findStopIndex(items, params.stopId, params.seq) : -1),
    [items, params],
  );
  const target = targetIndex >= 0 ? items[targetIndex] : undefined;
  const highlightSeq = !highlightCleared && target?.type === 'stop' ? target.stop.seq : null;
  useEffect(() => {
    const key = `${params?.stopId}-${params?.seq}`;
    if (targetIndex < 0 || scrolledFor.current === key) return;
    scrolledFor.current = key;
    const timer = setTimeout(() => {
      listRef.current?.scrollToIndex({ index: targetIndex, animated: !reducedMotion, viewPosition: 0.2 });
    }, 0);
    return () => clearTimeout(timer);
  }, [targetIndex, params, reducedMotion]);

  const openStop = useCallback(
    (stop: Stop) => {
      setHighlightCleared(true);
      router.push(`/routes/${routeId}/stops/${stop.id}?seq=${stop.seq}` as Href);
    },
    [router, routeId],
  );
  const openBus = useCallback((bus: Bus) => setSheetVehicle(bus.vehicle_id), []);

  if (!params) {
    return <NotFound onGoHome={() => router.replace('/' as Href)} title={t('route.title')} />;
  }

  const onRefresh = () => {
    if (!buses.online) {
      snackbar.show(t('status.offlineRefresh'));
      return;
    }
    void buses.refetch();
    if (detail.isError) void detail.refetch();
  };

  const hasBusData = !!buses.data;
  const refreshFailed = buses.isRefetchError || (buses.isError && hasBusData);
  const banner = pickBanner({
    online: buses.online,
    hasData: !!detail.data,
    refreshFailed,
    serviceStatus: buses.data ? safeServiceStatus(buses.data.service_status) : null,
  });
  const stale = isStale({ online: buses.online, refreshFailed });
  const alertSeqs = new Set(
    stops.filter((s) => findActiveAlert(alerts, routeId as string, s.seq)).map((s) => s.seq),
  );

  const modeTabs = (disabled: boolean) => (
    <SegmentedTabs<Mode>
      value={mode}
      onChange={setMode}
      disabled={disabled}
      options={[
        { value: 'list', label: t('route.list'), a11yLabel: t('route.listA11y'), testID: 'segment-list' },
        { value: 'map', label: t('route.map'), a11yLabel: t('route.mapA11y'), testID: 'segment-map' },
      ]}
    />
  );

  let content: React.ReactNode;
  if (detail.data && header) {
    const firstBus = normalizeHm(detail.data.route.first_bus_time);
    content = (
      <>
        <View style={[styles.fixed, { borderBottomColor: palette.border }]}>
          {modeTabs(false)}
          <LastUpdatedLine
            fetchedAt={buses.data?.fetched_at}
            refreshing={buses.isFetching}
            stale={isOld(buses.dataUpdatedAt, now())}
            placeholder={buses.isPending && buses.online ? t('route.loadingBuses') : undefined}
          />
        </View>
        {banner ? (
          <StatusBanner kind={banner} time={formatKstTime(buses.data?.fetched_at, false)} firstBus={firstBus} />
        ) : null}
        {mode === 'list' ? (
          <FlashList
            ref={listRef}
            testID="stop-list"
            data={items}
            extraData={`${stale}-${highlightSeq}-${[...alertSeqs].join(',')}`}
            keyExtractor={(item) => item.key}
            getItemType={(item) => item.type}
            ListHeaderComponent={<RouteInfoHeader route={header} />}
            onScrollBeginDrag={() => setHighlightCleared(true)}
            refreshControl={
              <RefreshControl refreshing={false} onRefresh={onRefresh} colors={[palette.accent]} tintColor={palette.accent} />
            }
            renderItem={({ item }) =>
              item.type === 'turning' ? (
                <TurningDivider />
              ) : (
                <StopRow
                  stop={item.stop}
                  buses={item.buses}
                  busKey={item.busKey}
                  routeName={detail.data.route.name}
                  stops={stops}
                  isFirst={item.isFirst}
                  isLast={item.isLast}
                  highlighted={highlightSeq === item.stop.seq}
                  alertOn={alertSeqs.has(item.stop.seq)}
                  stale={stale}
                  onPressStop={openStop}
                  onPressBus={openBus}
                />
              )
            }
          />
        ) : (
          <MapMode
            path={path}
            stops={stops}
            buses={busList}
            routeName={detail.data.route.name}
            selectedStopSeq={highlightSeq ?? params.seq}
            stale={stale}
            onPressBus={openBus}
            onPressStop={openStop}
            onShowList={() => setMode('list')}
          />
        )}
        <BusSheet
          visible={sheetVehicle !== null}
          routeName={detail.data.route.name}
          bus={busList.find((b) => b.vehicle_id === sheetVehicle) ?? null}
          stops={stops}
          onClose={() => setSheetVehicle(null)}
          onOpenStop={(stop) => {
            setSheetVehicle(null);
            openStop(stop);
          }}
        />
      </>
    );
  } else if (notFound) {
    content = <StateView kind="not-found" text={t('route.notFound')} onGoHome={() => router.replace('/' as Href)} />;
  } else {
    let state: React.ReactNode;
    if (detail.isError) {
      state =
        !buses.online && detail.error instanceof ApiError && detail.error.code === 'NETWORK' ? (
          <StateView kind="offline" onRetry={() => void detail.refetch()} />
        ) : (
          <StateView kind="error" error={detail.error} onRetry={() => void detail.refetch()} />
        );
    } else if (!buses.online && !detail.isFetching) {
      state = <StateView kind="offline" onRetry={() => void detail.refetch()} />;
    } else if (waking === 'gaveUp') {
      state = (
        <StateView kind="error" error={new ApiError('TIMEOUT', 'gave up')} onRetry={() => void detail.refetch()} />
      );
    } else if (waking === 'waking') {
      state = <StateView kind="waking" />;
    } else {
      state = <StateView kind="skeleton" rows={8} />;
    }
    // FL-02: with a known summary, the fixed area and the header are already in their final place;
    // realtime data that came first is held (not shown) until the detail arrives (05 §17-3).
    content = snapshot ? (
      <>
        <View style={[styles.fixed, { borderBottomColor: palette.border }]}>
          {modeTabs(true)}
          <LastUpdatedLine fetchedAt={null} refreshing={false} />
        </View>
        <RouteInfoHeader route={snapshot} />
        {state}
      </>
    ) : (
      state
    );
  }

  return (
    <SafeAreaView edges={['bottom']} style={[styles.screen, { backgroundColor: palette.background }]}>
      <Stack.Screen
        options={{
          title: detail.data?.route.name ?? (notFound ? undefined : snapshot?.name) ?? t('route.title'),
          headerRight: detail.data
            ? () => <FavoriteToggle route={detail.data.route} />
            : snapshot?.summary && !notFound
              ? () => <FavoriteToggle route={snapshot.summary as RouteSummary} />
              : undefined,
        }}
      />
      {content}
    </SafeAreaView>
  );
}

function MapMode({
  path,
  stops,
  ...rest
}: {
  path: ReturnType<typeof useRoutePath>;
  stops: Stop[];
  buses: Bus[];
  routeName: string;
  selectedStopSeq: number | null;
  stale: boolean;
  onPressBus: (bus: Bus) => void;
  onPressStop: (stop: Stop) => void;
  onShowList: () => void;
}) {
  const { t } = useTranslation();
  if (path.isPending) return <StateView kind="loading" />;
  if (path.isError) {
    return (
      <StateView
        kind="error"
        error={path.error}
        onRetry={() => void path.refetch()}
        secondary={{ label: t('route.listA11y'), onPress: rest.onShowList }}
      />
    );
  }
  if (!canDrawMap(path.data.points, stops)) {
    return (
      <StateView kind="empty" title={t('state.noMap')} action={{ label: t('route.listA11y'), onPress: rest.onShowList }} />
    );
  }
  return <RouteMapView path={path.data.points} stops={stops} {...rest} />;
}

function NotFound({ onGoHome, title }: { onGoHome: () => void; title: string }) {
  const { t } = useTranslation();
  const palette = usePalette();
  return (
    <SafeAreaView edges={['bottom']} style={[styles.screen, { backgroundColor: palette.background }]}>
      <Stack.Screen options={{ title }} />
      <StateView kind="not-found" text={t('route.notFound')} onGoHome={onGoHome} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  fixed: {
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    gap: Spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
});
