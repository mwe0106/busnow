import { FlashList } from '@shopify/flash-list';
import { useQueryClient } from '@tanstack/react-query';
import { type Href, Stack, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AccessibilityInfo, type HostInstance, RefreshControl, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ApiError } from '@/api/client';
import { queryKeys } from '@/api/query-keys';
import { safeRouteType, type StopBoardRow as Row } from '@/api/types';
import { type BannerKind, StatusBanner } from '@/components/banner';
import { Icon } from '@/components/icon';
import { LastUpdatedLine } from '@/components/last-updated';
import { useSnackbar } from '@/components/snackbar';
import { StateView } from '@/components/state-view';
import { AppText } from '@/components/text';
import { Spacing, usePalette } from '@/constants/theme';
import { now } from '@/lib/clock';
import { parseStopBoardParams, routeHref } from '@/lib/route-params';
import { formatKstTime } from '@/lib/time-format';
import { useWakingState } from '@/lib/use-waking-state';
import { AlertSheet } from '@/features/alerts/alert-sheet';
import { findActiveAlert, type LocalAlert, useLocalAlerts } from '@/features/alerts/alerts-store';
import { useAlertSync } from '@/features/alerts/use-alert-sync';
import { useReconnectedNotice } from '@/features/app/use-reconnected-notice';
import { FavoriteStopToggle } from '@/features/favorites/favorite-stop-toggle';
import { favoriteStopActions } from '@/features/favorites/favorite-stops-store';
import { recentStopActions } from '@/features/favorites/recent-stops-store';
import { isOld, isStale } from '@/features/route-detail/realtime-status';
import { setSearchTab } from '@/features/search/search-tab-store';

import { alertBlock, type BoardItem, buildBoardItems, noneRunning, rowKey } from './board-model';
import { StopBoardHeader } from './stop-board-header';
import { StopBoardRow } from './stop-board-row';
import { useStopBoard } from './use-stop-board';

type RawParams = { stopId?: string | string[]; ars?: string | string[] };

/** S08 stop arrivals board (01 SC-08·09, 03 §10-3, 05 §16-3). Assembles the board feature. */
export function StopBoardScreen({ params: raw }: { params: RawParams }) {
  const { t } = useTranslation();
  const palette = usePalette();
  const router = useRouter();
  const snackbar = useSnackbar();
  const queryClient = useQueryClient();
  useReconnectedNotice();
  const params = useMemo(() => parseStopBoardParams(raw), [raw]);
  const stopId = params?.stopId ?? null;
  const board = useStopBoard(stopId, params?.arsHint ?? null);
  const { online } = board;
  const alerts = useLocalAlerts();
  // Alert sync joins S08 only while this stop has an active local alert (01 A25).
  useAlertSync({ when: alerts.some((a) => a.alert.stop_id === stopId && a.alert.status === 'active') });
  const waiting = board.isPending && board.fetchStatus === 'fetching';
  const waking = useWakingState(waiting, board.errorUpdateCount);

  // Back from a cold-start deep link lands on S01's stops tab (01 §4-2, 05 F18).
  const valid = params !== null;
  useEffect(() => {
    if (valid) setSearchTab('stops');
  }, [valid]);

  // Recent stop on the first success; favorite snapshot on every success; 404 marks it gone (SC-09).
  const data = board.data;
  const stop = data?.stop;
  const recorded = useRef(false);
  useEffect(() => {
    if (!stop) return;
    if (!recorded.current) {
      recorded.current = true;
      recentStopActions.record(stop);
    }
    favoriteStopActions.updateSnapshot(stop);
  }, [stop]);
  const notFound = board.error instanceof ApiError && board.error.code === 'NOT_FOUND';
  useEffect(() => {
    if (notFound && stopId) favoriteStopActions.markStale(stopId);
  }, [notFound, stopId]);

  const items = useMemo(() => (data ? buildBoardItems(data.rows, now()) : []), [data]);

  // Stable callbacks so unchanged rows are not re-rendered on refresh (NFR-21).
  const alertsRef = useRef<LocalAlert[]>(alerts);
  useEffect(() => {
    alertsRef.current = alerts;
  }, [alerts]);
  const [sheet, setSheet] = useState<{ key: string; alert: LocalAlert | null } | null>(null);
  const bells = useRef(new Map<string, HostInstance>());
  const registerBell = useCallback((key: string, node: HostInstance | null) => {
    if (node) bells.current.set(key, node);
    else bells.current.delete(key);
  }, []);
  const onOpenAlert = useCallback((row: Row) => {
    setSheet({ key: rowKey(row), alert: findActiveAlert(alertsRef.current, row.route.id, row.stop_seq) ?? null });
  }, []);
  const onOpenRoute = useCallback(
    (row: Row) => {
      if (stopId) router.push(routeHref(row.route.id, stopId, row.stop_seq) as Href);
    },
    [router, stopId],
  );
  const closeSheet = useCallback(() => {
    const key = sheet?.key;
    setSheet(null);
    const node = key ? bells.current.get(key) : undefined;
    if (node) {
      try {
        AccessibilityInfo.sendAccessibilityEvent?.(node, 'focus');
      } catch {
        // best effort (03 §10-4)
      }
    }
  }, [sheet]);

  const goHome = () => router.replace('/' as Href);
  const shownStop = stop ?? board.snapshot;
  const title = shownStop?.name ?? t('board.title');

  let content: React.ReactNode;
  if (!params || notFound) {
    content = <StateView kind="not-found" text={t('board.notFound')} onGoHome={goHome} />;
  } else if (!data) {
    let state: React.ReactNode;
    if (board.isError) {
      state = online ? (
        <StateView kind="error" error={board.error} onRetry={() => void board.refetch()} />
      ) : (
        <StateView kind="offline" onRetry={() => void board.refetch()} />
      );
    } else if (!online) {
      state = <StateView kind="offline" onRetry={() => void board.refetch()} />;
    } else if (waking === 'gaveUp') {
      state = <StateView kind="error" error={new ApiError('TIMEOUT', 'gave up')} onRetry={() => void board.refetch()} />;
    } else if (waking === 'waking') {
      state = <StateView kind="waking" />;
    } else {
      state = <StateView kind="skeleton" rows={6} />;
    }
    content = (
      <>
        {board.snapshot ? <StopBoardHeader stop={board.snapshot} /> : null}
        {state}
      </>
    );
  } else {
    const nowMs = now();
    const refreshFailed = board.isRefetchError || (board.isError && !!data);
    const stale = isStale({ online, refreshFailed }) || isOld(board.dataUpdatedAt, nowMs);
    const banner: BannerKind | null = !online
      ? 'offline'
      : refreshFailed
        ? 'refreshFailed'
        : noneRunning(data, nowMs)
          ? 'noneRunning'
          : null;
    const sheetRow = sheet ? data.rows.find((r) => rowKey(r) === sheet.key) : undefined;

    const renderItem = ({ item }: { item: BoardItem }) => {
      switch (item.type) {
        case 'caption':
          return (
            <AppText variant="bodySmall" color="textSecondary" style={styles.caption} testID="board-caption">
              {t('board.sortCaption')}
            </AppText>
          );
        case 'group':
          return (
            <AppText
              variant="labelLarge"
              color="textSecondary"
              accessibilityRole="header"
              style={styles.group}
              testID={item.group === 1 ? 'board-group-notRunning' : 'board-group-error'}>
              {t(item.group === 1 ? 'board.groupNotRunning' : 'board.groupError')}
            </AppText>
          );
        case 'row': {
          const active = findActiveAlert(alerts, item.row.route.id, item.row.stop_seq);
          return (
            <StopBoardRow
              row={item.row}
              kind={item.kind}
              alertMinutes={active ? active.alert.minutes_before : null}
              stale={stale}
              block={alertBlock(item.kind, item.row.first, online)}
              onOpenRoute={onOpenRoute}
              onOpenAlert={onOpenAlert}
              registerBell={registerBell}
            />
          );
        }
      }
    };

    content = (
      <>
        <View style={styles.fixed}>
          {banner ? <StatusBanner kind={banner} time={formatKstTime(data.fetched_at, false)} /> : null}
          <View style={styles.updated}>
            <LastUpdatedLine fetchedAt={data.fetched_at} refreshing={board.isFetching} stale={isOld(board.dataUpdatedAt, nowMs)} />
          </View>
        </View>
        <FlashList
          data={items}
          keyExtractor={(item) => item.key}
          getItemType={(item) => item.type}
          renderItem={renderItem}
          extraData={alerts}
          ListHeaderComponent={<StopBoardHeader stop={data.stop} />}
          ListEmptyComponent={
            <View style={styles.empty} testID="board-empty" accessible accessibilityLiveRegion="polite">
              <Icon name="bus" size={48} color={palette.textSecondary} />
              <AppText variant="titleMedium" style={styles.center}>
                {t('board.noRoutes')}
              </AppText>
            </View>
          }
          refreshControl={
            <RefreshControl
              refreshing={false}
              onRefresh={() => (online ? void board.refetch() : snackbar.show(t('status.offlineRefresh')))}
              colors={[palette.accent]}
              tintColor={palette.accent}
            />
          }
        />
        {sheet && sheetRow ? (
          <AlertSheet
            visible
            onClose={closeSheet}
            routeId={sheetRow.route.id}
            routeName={sheetRow.route.name}
            routeType={safeRouteType(sheetRow.route.type)}
            direction={sheetRow.direction}
            stopId={data.stop.id}
            stopSeq={sheetRow.stop_seq}
            stopName={data.stop.name}
            arsId={data.stop.ars_id}
            // The newest first-bus eta at registration time (AC-08-20), even while the sheet is open.
            lastEtaSeconds={sheetRow.first?.eta_seconds ?? null}
            activeAlert={sheet.alert}
            onDuplicate={() => void queryClient.invalidateQueries({ queryKey: queryKeys.alerts('device') })}
          />
        ) : null}
      </>
    );
  }

  const showStar = valid && !notFound && shownStop;
  return (
    <SafeAreaView edges={['bottom']} style={[styles.screen, { backgroundColor: palette.background }]}>
      <Stack.Screen
        options={{
          title,
          headerRight: showStar ? () => <FavoriteStopToggle stop={shownStop} /> : undefined,
        }}
      />
      {content}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  fixed: {},
  updated: { paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm },
  caption: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.sm, paddingBottom: Spacing.xs },
  group: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.lg, paddingBottom: Spacing.xs },
  empty: { alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.xxl, paddingHorizontal: Spacing.lg },
  center: { textAlign: 'center' },
});
