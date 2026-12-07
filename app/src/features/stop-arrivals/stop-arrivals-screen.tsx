import { useQueryClient } from '@tanstack/react-query';
import { type Href, Stack, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ApiError } from '@/api/client';
import { useRouteDetail } from '@/api/queries';
import { queryKeys } from '@/api/query-keys';
import { safeRouteType, safeServiceStatus } from '@/api/types';
import { StatusBanner } from '@/components/banner';
import { Button } from '@/components/button';
import { Icon } from '@/components/icon';
import { useSnackbar } from '@/components/snackbar';
import { StateView } from '@/components/state-view';
import { AppText } from '@/components/text';
import { Radius, Spacing, usePalette } from '@/constants/theme';
import { now } from '@/lib/clock';
import { parseStopParams, routeHref, stopBoardHref } from '@/lib/route-params';
import { formatKstTime, normalizeHm } from '@/lib/time-format';
import { useWakingState } from '@/lib/use-waking-state';
import { AlertSheet } from '@/features/alerts/alert-sheet';
import { cancelAlert } from '@/features/alerts/alert-service';
import { findActiveAlert, useLocalAlerts } from '@/features/alerts/alerts-store';
import { useAlertSync } from '@/features/alerts/use-alert-sync';
import { useReconnectedNotice } from '@/features/app/use-reconnected-notice';
import { useStopArrivalsSnapshot } from '@/features/snapshots/stop-snapshot';
import { isOld, isStale, pickBanner } from '@/features/route-detail/realtime-status';

import { ArrivalCard } from './arrival-card';
import { StopInfo } from './stop-info';
import { useStopArrivals } from './use-stop-arrivals';

type RawParams = { routeId?: string | string[]; stopId?: string | string[]; seq?: string | string[] };

/** S03 stop arrivals + arrival alert (01 SC-03·04, 03 §4 S03). */
export function StopArrivalsScreen({ params: raw }: { params: RawParams }) {
  const { t } = useTranslation();
  const palette = usePalette();
  const router = useRouter();
  const snackbar = useSnackbar();
  const queryClient = useQueryClient();
  useReconnectedNotice();
  const params = useMemo(() => parseStopParams(raw), [raw]);
  const detail = useRouteDetail(params?.routeId ?? null);

  // The stop comes from the shared route detail cache (NFR-03); no seq → the stop's first seq (02 G12).
  const stop = useMemo(() => {
    if (!params || !detail.data) return null;
    const list = detail.data.stops;
    return params.seq !== null
      ? (list.find((s) => s.seq === params.seq && s.id === params.stopId) ?? null)
      : (list.find((s) => s.id === params.stopId) ?? null);
  }, [params, detail.data]);

  // FL-01 (05 §17-3): with a seq in the URL, arrivals start together with the detail. The URL values
  // equal the stop found in the detail (same id + seq), so the query key does not change. Without a
  // seq the stop must come from the detail first. A failed detail or a missing stop stops them.
  const detailFailed = detail.isError && !detail.data;
  const target =
    stop ??
    (params && params.seq !== null && !detail.data && !detailFailed ? { id: params.stopId, seq: params.seq } : null);
  const arrivals = useStopArrivals(params?.routeId ?? null, target?.id ?? null, target?.seq ?? null);
  // FL-02 (05 §17-4): stop/route values the app already knows, for the first frame.
  const snapshot = useStopArrivalsSnapshot(params?.routeId ?? null, params?.stopId ?? null, params?.seq ?? null);
  const alerts = useLocalAlerts();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const waking = useWakingState(detail.isPending && detail.fetchStatus === 'fetching', detail.errorUpdateCount);
  useAlertSync();

  const goHome = () => router.replace('/' as Href);
  const routeName = detail.data?.route.name;

  // Snapshot shown while the detail is missing: stop info in its final place, cards area waits.
  const withSnapshot = (state: React.ReactNode, cardsRows: boolean) =>
    snapshot ? (
      <ScrollView contentContainerStyle={styles.body}>
        <StopInfo
          value={{
            stopName: snapshot.stopName,
            arsId: snapshot.arsId,
            direction: snapshot.direction,
            routeName: snapshot.route?.name ?? null,
            routeType: snapshot.route?.type ?? null,
          }}
          fetchedAt={null}
          refreshing={false}
          stale={false}
        />
        {cardsRows ? <StateView kind="skeleton" rows={2} /> : state}
      </ScrollView>
    ) : (
      state
    );

  let content: React.ReactNode;
  if (!params) {
    content = <StateView kind="not-found" text={t('stop.notFound')} onGoHome={goHome} />;
  } else if (detailFailed) {
    content =
      detail.error instanceof ApiError && detail.error.code === 'NOT_FOUND' ? (
        <StateView kind="not-found" text={t('route.notFound')} onGoHome={goHome} />
      ) : (
        withSnapshot(<StateView kind="error" error={detail.error} onRetry={() => void detail.refetch()} />, false)
      );
  } else if (!detail.data) {
    content =
      waking === 'gaveUp'
        ? withSnapshot(
            <StateView kind="error" error={new ApiError('TIMEOUT', 'gave up')} onRetry={() => void detail.refetch()} />,
            false,
          )
        : waking === 'waking'
          ? withSnapshot(<StateView kind="waking" />, false)
          : withSnapshot(<StateView kind="skeleton" rows={3} />, true);
  } else if (!stop) {
    content = <StateView kind="not-found" text={t('stop.notFound')} onGoHome={goHome} />;
  } else {
    const route = detail.data.route;
    const data = arrivals.data;
    const refreshFailed = arrivals.isRefetchError || (arrivals.isError && !!data);
    const status = data ? safeServiceStatus(data.service_status) : null;
    const banner = pickBanner({ online: arrivals.online, hasData: !!data, refreshFailed, serviceStatus: status });
    const stale = isStale({ online: arrivals.online, refreshFailed });
    const firstBus = normalizeHm(route.first_bus_time);
    const activeAlert = findActiveAlert(alerts, route.id, stop.seq);
    const noBus = !!data && (data.first === null || data.first.eta_seconds === null);
    const disabledReason = !arrivals.online
      ? t('alert.disabledOffline')
      : noBus || status === 'ended'
        ? t('alert.disabledNotRunning')
        : undefined;

    let cards: React.ReactNode;
    if (data) {
      cards =
        data.first === null ? (
          <View testID="arrival-none" style={[styles.card, { backgroundColor: palette.surface }]} accessible>
            <AppText variant="titleMedium">{t('arrival.noneRunning')}</AppText>
            {firstBus ? (
              <AppText variant="bodyMedium" color="textSecondary">
                {t('arrival.firstBusAt', { time: firstBus })}
              </AppText>
            ) : null}
          </View>
        ) : (
          <>
            <ArrivalCard which="first" arrival={data.first} emptyText={t('arrival.noneRunning')} stale={stale} />
            <ArrivalCard
              which="second"
              arrival={data.second}
              emptyText={data.first.is_last_bus ? t('arrival.noNext') : t('arrival.unknown')}
              stale={stale}
            />
          </>
        );
    } else if (arrivals.isError) {
      cards = <StateView kind="error" error={arrivals.error} onRetry={() => void arrivals.refetch()} />;
    } else if (!arrivals.online) {
      cards = <StateView kind="offline" onRetry={() => void arrivals.refetch()} />;
    } else {
      cards = <StateView kind="skeleton" rows={2} />;
    }

    content = (
      <>
        {banner ? <StatusBanner kind={banner} time={formatKstTime(data?.fetched_at, false)} firstBus={firstBus} /> : null}
        <ScrollView
          contentContainerStyle={styles.body}
          refreshControl={
            <RefreshControl
              refreshing={false}
              onRefresh={() => (arrivals.online ? void arrivals.refetch() : snackbar.show(t('status.offlineRefresh')))}
              colors={[palette.accent]}
              tintColor={palette.accent}
            />
          }>
          <StopInfo
            value={{
              stopName: stop.name,
              arsId: stop.ars_id,
              direction: stop.direction,
              routeName: route.name,
              routeType: safeRouteType(route.type),
            }}
            fetchedAt={data?.fetched_at}
            refreshing={arrivals.isFetching}
            stale={isOld(arrivals.dataUpdatedAt, now())}
          />
          {cards}
          {activeAlert ? (
            <View style={styles.alertOn}>
              <View style={styles.alertStatus} testID="alert-status" accessible>
                <Icon name="bell" size={20} color={palette.success} />
                <AppText variant="bodyLarge">{t('alert.on', { min: activeAlert.alert.minutes_before })}</AppText>
              </View>
              <Button
                testID="alert-cancel"
                variant="outlined"
                fullWidth
                label={t('alert.cancel')}
                loading={cancelling}
                disabled={!arrivals.online}
                disabledReason={t('alert.disabledOffline')}
                onPress={async () => {
                  setCancelling(true);
                  try {
                    await cancelAlert(activeAlert);
                    snackbar.show(t('alert.cancelled'));
                  } catch (error) {
                    snackbar.show(t(`error.${error instanceof ApiError ? error.code : 'UNKNOWN'}`));
                  } finally {
                    setCancelling(false);
                  }
                }}
              />
            </View>
          ) : (
            <View style={styles.gap}>
              <Button
                testID="alert-open-sheet"
                fullWidth
                label={t('alert.open')}
                disabled={!!disabledReason || !data}
                disabledReason={disabledReason}
                onPress={() => setSheetOpen(true)}
              />
              {disabledReason ? (
                <AppText variant="bodyMedium" color="textSecondary" testID="alert-disabled-reason">
                  {disabledReason}
                </AppText>
              ) : null}
            </View>
          )}
          <Button
            testID="view-route-button"
            variant="outlined"
            fullWidth
            label={t('stop.viewRoute')}
            onPress={() => router.push(routeHref(route.id, stop.id, stop.seq) as Href)}
          />
          <Button
            testID="view-stop-board"
            variant="outlined"
            fullWidth
            label={t('board.allRoutes')}
            onPress={() => router.push(stopBoardHref(stop.id, stop.ars_id) as Href)}
          />
        </ScrollView>
        <AlertSheet
          visible={sheetOpen}
          onClose={() => setSheetOpen(false)}
          routeId={route.id}
          routeName={route.name}
          stopId={stop.id}
          stopSeq={stop.seq}
          stopName={stop.name}
          arsId={stop.ars_id}
          routeType={safeRouteType(route.type)}
          direction={stop.direction}
          lastEtaSeconds={data?.first?.eta_seconds ?? null}
          onDuplicate={() => void queryClient.invalidateQueries({ queryKey: queryKeys.alerts('device') })}
        />
      </>
    );
  }

  return (
    <SafeAreaView edges={['bottom']} style={[styles.screen, { backgroundColor: palette.background }]}>
      <Stack.Screen
        options={{ title: stop?.name ?? routeName ?? snapshot?.stopName ?? snapshot?.route?.name ?? t('route.title') }}
      />
      {content}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: { padding: Spacing.lg, gap: Spacing.md },
  card: { borderRadius: Radius.lg, padding: Spacing.lg, gap: Spacing.xs },
  alertOn: { gap: Spacing.sm },
  alertStatus: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, minHeight: 48 },
  gap: { gap: Spacing.xs },
});
