import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { safeRouteType, type RouteSummary } from '@/api/types';
import { RouteTypeBadge } from '@/components/badges';
import { routeMeta } from '@/components/route-row';
import { AppText } from '@/components/text';
import { Spacing } from '@/constants/theme';

/** Route number (display, text color) + type badge, terminals, timetable — scrolls with the list. */
export function RouteInfoHeader({ route }: { route: RouteSummary }) {
  const { t } = useTranslation();
  const meta = routeMeta(t, route);
  return (
    <View style={styles.wrap} testID="route-header">
      <View style={styles.titleRow}>
        <AppText variant="display" accessibilityRole="header">
          {route.name}
        </AppText>
        <RouteTypeBadge type={safeRouteType(route.type)} />
      </View>
      <AppText variant="bodyLarge" numberOfLines={2} ellipsizeMode="tail">
        {route.start_stop_name} ↔ {route.end_stop_name}
      </AppText>
      {meta ? (
        <AppText variant="bodyMedium" color="textSecondary">
          {meta}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md, gap: Spacing.xs },
  titleRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.sm },
});
