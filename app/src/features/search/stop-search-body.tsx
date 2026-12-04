import { FlashList } from '@shopify/flash-list';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { type HostInstance, StyleSheet, View } from 'react-native';

import { ApiError } from '@/api/client';
import { useStopSearch } from '@/api/queries';
import type { StopSummary } from '@/api/types';
import { Button } from '@/components/button';
import { StateView } from '@/components/state-view';
import { StopSearchRow } from '@/components/stop-search-row';
import { AppText } from '@/components/text';
import { Spacing } from '@/constants/theme';
import type { StopSearchCheck } from '@/constants/validation';
import { exampleStopName } from '@/i18n';
import { useA11yFocus } from '@/lib/use-a11y-focus';
import { useWakingState } from '@/lib/use-waking-state';

import { stopTabCrossHint } from './cross-hint';

/**
 * Stops tab body while typing (03 §10-1): input that is not requested shows only the cross hint
 * (or nothing — the message line under the field explains); valid input shows results.
 */
export function StopSearchBody({
  check,
  query,
  online,
  onOpen,
  onCrossToRoutes,
  focusToken,
}: {
  check: StopSearchCheck;
  query: string;
  online: boolean;
  onOpen: (stop: StopSummary) => void;
  onCrossToRoutes: () => void;
  focusToken: number;
}) {
  const { t } = useTranslation();
  const search = useStopSearch(check.kind === 'ok' ? query : '');
  const waiting = query.length > 0 && search.isPending && search.fetchStatus === 'fetching';
  const waking = useWakingState(waiting, `${query}-${search.errorUpdateCount}`);
  const titleRef = useRef<HostInstance>(null);
  useA11yFocus(titleRef, focusToken, !!search.data);

  if (check.kind !== 'ok') {
    const cross = stopTabCrossHint(check);
    return cross ? (
      <View style={styles.cross}>
        <Button
          testID="cross-to-routes"
          variant="outlined"
          icon="swap"
          label={t('stopSearch.crossToRoutes', { q: cross })}
          hint={t('stopSearch.crossToRoutesHint')}
          onPress={onCrossToRoutes}
        />
      </View>
    ) : null;
  }
  if (query === '' || search.isPending) {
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
    return check.mode === 'ars' ? (
      <StateView kind="empty" announce title={t('stopSearch.notFoundArs', { ars: query })} description={t('stopSearch.checkSign')} />
    ) : (
      <StateView kind="empty" announce title={t('stopSearch.notFoundName', { q: check.display })} description={t('stopSearch.example', { name: exampleStopName() })} />
    );
  }
  return (
    <View style={styles.flex} testID="stop-search-results">
      <AppText ref={titleRef} variant="titleMedium" style={styles.resultCount} accessibilityLiveRegion="polite">
        {t('stopSearch.resultCount', { count: search.data.length })}
      </AppText>
      <FlashList
        data={search.data}
        keyExtractor={(stop) => stop.id}
        renderItem={({ item }) => <StopSearchRow stop={item} onPress={onOpen} />}
        keyboardShouldPersistTaps="handled"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  cross: { paddingHorizontal: Spacing.lg, paddingVertical: Spacing.xs, alignItems: 'flex-start' },
  resultCount: { paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm },
});
