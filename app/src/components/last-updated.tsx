import { useTranslation } from 'react-i18next';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { Spacing, usePalette } from '@/constants/theme';
import { formatKstTime, formatTimeForA11y } from '@/lib/time-format';

import { DemoBadge } from './demo-badge';
import { AppText } from './text';

/**
 * "(demo) · Updated 08:12:30 (o)" line (03 §6-2). No live region: a 15 s refresh must not be read
 * aloud. The refreshing indicator has a reserved slot so the layout does not jump.
 */
export function LastUpdatedLine({
  fetchedAt,
  refreshing,
  stale,
  placeholder,
}: {
  fetchedAt: string | null | undefined;
  refreshing: boolean;
  /** Last success is older than 45 s → warning color. */
  stale?: boolean;
  /** Shown instead of the time before the first realtime response, e.g. "Loading bus positions". */
  placeholder?: string;
}) {
  const { t } = useTranslation();
  const palette = usePalette();
  const time = formatKstTime(fetchedAt);
  return (
    <View style={styles.row}>
      <DemoBadge />
      <View style={styles.timeRow}>
        {time ? (
          <AppText
            testID="last-updated"
            variant="bodySmall"
            color={stale ? 'warning' : 'textSecondary'}
            tabular
            accessibilityLabel={t('status.lastUpdated', { time: formatTimeForA11y(t, fetchedAt) })}>
            {t('status.lastUpdated', { time })}
          </AppText>
        ) : placeholder ? (
          <AppText variant="bodySmall" color="textSecondary">
            {placeholder}
          </AppText>
        ) : null}
        <View style={styles.spinnerSlot} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          {refreshing ? <ActivityIndicator size="small" color={palette.accent} /> : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.sm },
  timeRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  spinnerSlot: { width: 16, minHeight: 16, alignItems: 'center', justifyContent: 'center' },
});
