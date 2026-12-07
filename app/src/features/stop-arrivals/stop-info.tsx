import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import type { RouteType } from '@/api/types';
import { RouteTypeBadge } from '@/components/badges';
import { LastUpdatedLine } from '@/components/last-updated';
import { SkeletonBar } from '@/components/skeleton';
import { AppText } from '@/components/text';
import { Spacing } from '@/constants/theme';

export type StopInfoValue = {
  stopName: string | null;
  arsId: string | null;
  direction: string | null;
  routeName: string | null;
  routeType: RouteType | null;
};

/**
 * S03 stop + route block (03 §4 S03). The same component draws a snapshot before the route detail
 * arrives and the detail afterwards (FL-02, 05 §17-4); unknown parts are placeholder bars of the
 * same height so nothing moves when the values are replaced.
 */
export function StopInfo({
  value,
  fetchedAt,
  refreshing,
  stale,
}: {
  value: StopInfoValue;
  fetchedAt: string | null | undefined;
  refreshing: boolean;
  stale: boolean;
}) {
  const { t } = useTranslation();
  const sub = [
    value.arsId ? t('route.arsLabel', { ars: value.arsId }) : null,
    value.direction ? t('route.toward', { name: value.direction }) : null,
  ]
    .filter(Boolean)
    .join(t('common.separator'));
  return (
    <View style={styles.info} testID="stop-info">
      {value.stopName ? (
        <AppText variant="titleLarge" accessibilityRole="header" numberOfLines={2}>
          {value.stopName}
        </AppText>
      ) : (
        <SkeletonBar width="60%" height={28} testID="stop-info-pending" />
      )}
      {sub ? (
        <AppText variant="bodyMedium" color="textSecondary">
          {sub}
        </AppText>
      ) : null}
      {value.routeName ? (
        <View style={styles.routeRow}>
          <AppText variant="titleMedium">{value.routeName}</AppText>
          {value.routeType ? <RouteTypeBadge type={value.routeType} /> : null}
        </View>
      ) : (
        <SkeletonBar width="30%" height={24} />
      )}
      <LastUpdatedLine fetchedAt={fetchedAt} refreshing={refreshing} stale={stale} />
    </View>
  );
}

const styles = StyleSheet.create({
  info: { gap: Spacing.xs },
  routeRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.sm },
});
