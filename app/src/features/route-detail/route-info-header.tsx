import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { RouteTypeBadge } from '@/components/badges';
import { routeMeta } from '@/components/route-row';
import { SkeletonBar } from '@/components/skeleton';
import { AppText } from '@/components/text';
import { Spacing } from '@/constants/theme';
import type { RouteSnapshot } from '@/features/snapshots/route-snapshot';

/**
 * Route number (display, text color) + type badge, terminals, timetable — scrolls with the list.
 * Takes a snapshot so the same component shows a known summary before the detail arrives and the
 * detail afterwards (FL-02, 05 §17-4). A partial snapshot (number only) keeps placeholder bars where
 * the unknown lines go, so the layout does not move when the detail lands.
 */
export function RouteInfoHeader({ route }: { route: RouteSnapshot }) {
  const { t } = useTranslation();
  const summary = route.summary;
  const meta = summary ? routeMeta(t, summary) : null;
  return (
    <View style={styles.wrap} testID="route-header">
      <View style={styles.titleRow}>
        <AppText variant="display" accessibilityRole="header">
          {route.name}
        </AppText>
        {route.type ? <RouteTypeBadge type={route.type} /> : null}
      </View>
      {summary ? (
        <AppText variant="bodyLarge" numberOfLines={2} ellipsizeMode="tail">
          {summary.start_stop_name} ↔ {summary.end_stop_name}
        </AppText>
      ) : (
        <SkeletonBar width="70%" height={24} testID="route-header-pending" />
      )}
      {meta ? (
        <AppText variant="bodyMedium" color="textSecondary">
          {meta}
        </AppText>
      ) : summary ? null : (
        <SkeletonBar width="50%" height={20} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md, gap: Spacing.xs },
  titleRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.sm },
});
