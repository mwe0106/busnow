import type { TFunction } from 'i18next';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { type AccessibilityActionEvent, Pressable, StyleSheet, View } from 'react-native';

import { safeRouteType, type RouteSummary } from '@/api/types';
import { Spacing, usePalette } from '@/constants/theme';

import { RouteTypeBadge } from './badges';
import { Icon } from './icon';
import { AppText } from './text';

type Props = {
  route: RouteSummary;
  onPress: (route: RouteSummary) => void;
  /** Favorite whose route no longer exists (EX-08). */
  stale?: boolean;
  /** Recent list: long press / accessibility action "delete" (03 §3-3). */
  onDelete?: (route: RouteSummary) => void;
  testID?: string;
};

export function routeMeta(t: TFunction, route: RouteSummary): string {
  const first = route.first_bus_time;
  const last = route.last_bus_time;
  return [
    first && last
      ? t('search.hours', { first, last })
      : first
        ? t('search.firstOnly', { first })
        : last
          ? t('search.lastOnly', { last })
          : null,
    route.interval_min ? t('search.interval', { min: route.interval_min }) : null,
  ]
    .filter(Boolean)
    .join(t('common.separator'));
}

/** Route row (03 §3-3): number in `text` color + type badge, terminals, timetable. */
export const RouteRow = memo(function RouteRow({ route, onPress, stale, onDelete, testID }: Props) {
  const { t } = useTranslation();
  const palette = usePalette();
  const type = safeRouteType(route.type);
  const meta = stale ? t('home.staleRoute') : routeMeta(t, route);
  const label = [
    t('search.rowLabel', {
      type: t(`routeType.${type}`),
      name: route.name,
      from: route.start_stop_name,
      to: route.end_stop_name,
    }),
    meta,
  ]
    .filter(Boolean)
    .join(', ');

  const onAction = (event: AccessibilityActionEvent) => {
    if (event.nativeEvent.actionName === 'delete') onDelete?.(route);
    if (event.nativeEvent.actionName === 'activate') onPress(route);
  };

  return (
    <Pressable
      testID={testID ?? `route-row-${route.id}`}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={t('search.rowHint')}
      accessibilityActions={onDelete ? [{ name: 'activate' }, { name: 'delete', label: t('common.delete') }] : undefined}
      onAccessibilityAction={onDelete ? onAction : undefined}
      onPress={() => onPress(route)}
      onLongPress={onDelete ? () => onDelete(route) : undefined}
      android_ripple={{ color: palette.text, foreground: true }}
      style={({ pressed }) => [
        styles.row,
        { borderBottomColor: palette.border },
        pressed && { backgroundColor: palette.surface },
      ]}>
      <View style={styles.main}>
        <View style={styles.header}>
          <AppText variant="titleLarge">{route.name}</AppText>
          <RouteTypeBadge type={type} />
        </View>
        {route.start_stop_name || route.end_stop_name ? (
          <AppText variant="bodyLarge" numberOfLines={2} ellipsizeMode="tail">
            {route.start_stop_name} ↔ {route.end_stop_name}
          </AppText>
        ) : null}
        {meta ? (
          <AppText variant="bodyMedium" color={stale ? 'warning' : 'textSecondary'}>
            {meta}
          </AppText>
        ) : null}
      </View>
      <Icon name="chevronRight" size={24} color={palette.textSecondary} />
    </Pressable>
  );
});

const styles = StyleSheet.create({
  row: {
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: Spacing.sm,
  },
  main: { flex: 1, gap: Spacing.xs },
  header: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Spacing.sm },
});
