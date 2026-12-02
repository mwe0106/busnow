import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { type Arrival, safeCongestion } from '@/api/types';
import { congestionKey, CongestionBadge, LastBusBadge, LowFloorBadge, StaleBadge } from '@/components/badges';
import { AppText } from '@/components/text';
import { Radius, Spacing, usePalette } from '@/constants/theme';
import { plateTail } from '@/features/route-detail/build-stop-items';

import { describeArrival } from './format-arrival';

/** First / second bus card (03 §4 S03). `arrival` null → "no next bus" text. */
export function ArrivalCard({
  which,
  arrival,
  emptyText,
  stale,
}: {
  which: 'first' | 'second';
  arrival: Arrival | null;
  emptyText: string;
  stale: boolean;
}) {
  const { t } = useTranslation();
  const palette = usePalette();
  const title = t(which === 'first' ? 'arrival.first' : 'arrival.second');
  const testID = which === 'first' ? 'arrival-first' : 'arrival-second';

  if (!arrival) {
    return (
      <View testID={testID} style={[styles.card, { backgroundColor: palette.surface }]} accessible accessibilityLabel={`${title}, ${emptyText}`}>
        <AppText variant="bodySmall" color="textSecondary">
          {title}
        </AppText>
        <AppText variant="titleMedium" color="textSecondary">
          {emptyText}
        </AppText>
      </View>
    );
  }

  const text = describeArrival(t, arrival);
  const tail = plateTail(arrival.plate_no);
  const congestion = safeCongestion(arrival.congestion);
  const label = [
    title,
    text.main,
    text.stops,
    tail ? t('bus.vehicle', { plate: tail }) : null,
    t('bus.a11yCongestion', { level: t(congestionKey(congestion)) }),
    arrival.low_floor ? t('bus.a11yLowFloor') : null,
    arrival.is_last_bus ? t('bus.lastBus') : null,
    stale ? t('bus.stale') : null,
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <View testID={testID} style={[styles.card, { backgroundColor: palette.surface }]} accessible accessibilityLabel={label}>
      <AppText variant="bodySmall" color="textSecondary">
        {title}
      </AppText>
      <View style={styles.wrapRow}>
        <AppText variant={which === 'first' ? 'display' : 'titleLarge'} tabular>
          {text.main}
        </AppText>
        {arrival.is_last_bus ? <LastBusBadge /> : null}
        {stale ? <StaleBadge /> : null}
      </View>
      {text.stops ? (
        <AppText variant={which === 'first' ? 'titleMedium' : 'bodyLarge'} tabular>
          {text.stops}
        </AppText>
      ) : null}
      <View style={styles.wrapRow}>
        <AppText variant="bodyMedium" tabular>
          {tail ? t('bus.vehicle', { plate: tail }) : t('bus.noPlate')}
        </AppText>
        <CongestionBadge level={congestion} />
        {arrival.low_floor ? <LowFloorBadge /> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: Radius.lg, padding: Spacing.lg, gap: Spacing.xs },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.sm },
});
