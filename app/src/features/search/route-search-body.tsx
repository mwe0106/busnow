import { FlashList } from '@shopify/flash-list';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { type HostInstance, StyleSheet, View } from 'react-native';

import { ApiError } from '@/api/client';
import { useRouteSearch } from '@/api/queries';
import type { RouteSummary } from '@/api/types';
import { RouteRow } from '@/components/route-row';
import { StateView } from '@/components/state-view';
import { AppText } from '@/components/text';
import { Spacing } from '@/constants/theme';
import { useA11yFocus } from '@/lib/use-a11y-focus';
import { useWakingState } from '@/lib/use-waking-state';

import { routeTabCrossHint } from './cross-hint';

/** Routes tab results (FR-01·02, unchanged) + the "find stop number" cross hint (FR-31). */
export function RouteSearchBody({
  query,
  online,
  onOpen,
  onCrossToStops,
  focusToken,
}: {
  query: string;
  online: boolean;
  onOpen: (route: RouteSummary) => void;
  onCrossToStops: () => void;
  focusToken: number;
}) {
  const { t } = useTranslation();
  const search = useRouteSearch(query);
  const waiting = query.length > 0 && search.isPending && search.fetchStatus === 'fetching';
  const waking = useWakingState(waiting, `${query}-${search.errorUpdateCount}`);
  const titleRef = useRef<HostInstance>(null);
  useA11yFocus(titleRef, focusToken, !!search.data);

  if (search.isPending) {
    if (!online) return <StateView kind="offline" onRetry={() => void search.refetch()} />;
    if (waking === 'gaveUp')
      return <StateView kind="error" error={new ApiError('TIMEOUT', 'gave up')} onRetry={() => void search.refetch()} />;
    if (waking === 'waking') return <StateView kind="waking" />;
    return <StateView kind="skeleton" rows={4} />;
  }
  if (search.isError) {
    return !online ? (
      <StateView kind="offline" onRetry={() => void search.refetch()} />
    ) : (
      <StateView kind="error" error={search.error} onRetry={() => void search.refetch()} />
    );
  }
  if (search.data.length === 0) {
    const cross = routeTabCrossHint(query, 0);
    return (
      <StateView
        kind="empty"
        announce
        title={t('search.empty', { query })}
        description={cross ? t('stopSearch.crossToStopsQuestion') : t('search.emptyExample')}
        action={
          cross
            ? {
                label: t('stopSearch.crossToStops', { q: cross }),
                hint: t('stopSearch.crossToStopsHint'),
                icon: 'swap',
                testID: 'cross-to-stops',
                onPress: onCrossToStops,
              }
            : undefined
        }
      />
    );
  }
  return (
    <View style={styles.flex} testID="search-results">
      <AppText ref={titleRef} variant="titleMedium" style={styles.resultCount} accessibilityLiveRegion="polite">
        {t('search.resultCount', { count: search.data.length })}
      </AppText>
      <FlashList
        data={search.data}
        keyExtractor={(route) => route.id}
        renderItem={({ item }) => <RouteRow route={item} onPress={onOpen} />}
        keyboardShouldPersistTaps="handled"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  resultCount: { paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm },
});
