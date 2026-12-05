import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import type { StopSummary } from '@/api/types';
import { stopIdentityLabel } from '@/components/stop-search-row';
import { AppText } from '@/components/text';
import { Spacing } from '@/constants/theme';

/**
 * Stop info at the top of the S08 list (03 §10-3-2): name (2 lines), "정류장 번호 90013 · ○○ 방면".
 * Scrolls with the list so rows keep room at 200 % text. Read as one header.
 */
export function StopBoardHeader({ stop }: { stop: Pick<StopSummary, 'name' | 'ars_id' | 'direction'> }) {
  const { t } = useTranslation();
  const sub = [
    stop.ars_id ? t('route.arsLabel', { ars: stop.ars_id }) : t('stopInfo.arsLabelNone'),
    stop.direction ? t('route.toward', { name: stop.direction }) : null,
  ]
    .filter(Boolean)
    .join(t('common.separator'));
  return (
    <View
      style={styles.wrap}
      testID="board-header"
      accessible
      accessibilityRole="header"
      accessibilityLabel={stopIdentityLabel(t, stop)}>
      <AppText variant="titleLarge" numberOfLines={2}>
        {stop.name}
      </AppText>
      <AppText variant="bodyMedium" color="textSecondary" tabular>
        {sub}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.lg, paddingBottom: Spacing.sm, gap: Spacing.xs },
});
