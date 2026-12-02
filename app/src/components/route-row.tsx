import { Link } from 'expo-router';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { RouteSummary } from '@/api/types';
import { RouteTypeColor, Spacing, usePalette } from '@/constants/theme';

type Props = { route: RouteSummary };

export const RouteRow = memo(function RouteRow({ route }: Props) {
  const { t } = useTranslation();
  const palette = usePalette();
  const color = RouteTypeColor[route.type];

  return (
    <Link
      href={{ pathname: '/routes/[routeId]', params: { routeId: route.id, name: route.name } }}
      asChild>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${t(`routeType.${route.type}`)} ${route.name}`}
        style={({ pressed }) => [
          styles.row,
          { borderBottomColor: palette.border },
          pressed && { backgroundColor: palette.surface },
        ]}>
        <View style={styles.header}>
          <Text style={[styles.name, { color }]}>{route.name}</Text>
          <View style={[styles.badge, { backgroundColor: color }]}>
            <Text style={styles.badgeText}>{t(`routeType.${route.type}`)}</Text>
          </View>
        </View>
        <Text style={[styles.terminals, { color: palette.text }]} numberOfLines={1}>
          {route.start_stop_name} ↔ {route.end_stop_name}
        </Text>
        <Text style={[styles.meta, { color: palette.textSecondary }]}>
          {[
            route.first_bus_time && route.last_bus_time
              ? t('search.hours', { first: route.first_bus_time, last: route.last_bus_time })
              : null,
            route.interval_min ? t('search.interval', { min: route.interval_min }) : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </Text>
      </Pressable>
    </Link>
  );
});

const styles = StyleSheet.create({
  row: {
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: Spacing.xs,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  name: { fontSize: 22, fontWeight: '700' },
  badge: { borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2 },
  badgeText: { color: '#FFFFFF', fontSize: 12, fontWeight: '600' },
  terminals: { fontSize: 15 },
  meta: { fontSize: 13 },
});
