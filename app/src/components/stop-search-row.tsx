import type { TFunction } from 'i18next';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { type AccessibilityActionEvent, Pressable, StyleSheet, View } from 'react-native';

import type { StopSummary } from '@/api/types';
import { Radius, Spacing, usePalette } from '@/constants/theme';

import { Icon } from './icon';
import { AppText } from './text';

/** "90013" → "9 0 0 1 3" so screen readers read digits, not a large number (01 NFR-25). */
export function spellDigits(value: string): string {
  return value.split('').join(' ');
}

/** "외 N" count: total routes minus the ones shown (02 §10-2 `route_count`). 0 when unknown. */
export function moreRouteCount(stop: Pick<StopSummary, 'routes' | 'route_count'>): number {
  if (!stop.routes || stop.route_count === null) return 0;
  return Math.max(0, stop.route_count - stop.routes.length);
}

/** "강남역, 정류장 번호 9 0 0 1 3, 강남공원 방면" — shared by the result row and the S08 header. */
export function stopIdentityLabel(t: TFunction, stop: Pick<StopSummary, 'name' | 'ars_id' | 'direction'>): string {
  return [
    stop.name,
    stop.ars_id ? t('stopInfo.a11yArs', { digits: spellDigits(stop.ars_id) }) : t('stopInfo.arsLabelNone'),
    stop.direction ? t('route.toward', { name: stop.direction }) : null,
  ]
    .filter(Boolean)
    .join(', ');
}

/** Whole-row label (03 §10-2): name, spelled stop number, direction, routes (+N more) or "gone". */
export function stopRowLabel(t: TFunction, stop: StopSummary, gone = false): string {
  const parts = [stopIdentityLabel(t, stop)];
  if (gone) parts.push(t('stopInfo.gone'));
  else if (stop.routes && stop.routes.length > 0) {
    const list = stop.routes.map((r) => r.name).join(', ');
    const more = moreRouteCount(stop);
    parts.push(more > 0 ? t('stopInfo.a11yRoutesMore', { list, count: more }) : t('stopInfo.a11yRoutes', { list }));
  }
  return parts.join(', ');
}

type Props = {
  stop: StopSummary;
  onPress: (stop: StopSummary) => void;
  /** Favorite whose stop no longer exists (SC-09-7). */
  gone?: boolean;
  /** Recent list: long press / accessibility action "delete". */
  onDelete?: (stop: StopSummary) => void;
  testID?: string;
};

/**
 * Stop result row (03 §10-2): name / stop number first (tabular, so same-name stops line up) and
 * direction / neutral route chips (max 5 + "+N"). The whole row is one touch target.
 */
export const StopSearchRow = memo(function StopSearchRow({ stop, onPress, gone, onDelete, testID }: Props) {
  const { t } = useTranslation();
  const palette = usePalette();
  const more = moreRouteCount(stop);

  const onAction = (event: AccessibilityActionEvent) => {
    if (event.nativeEvent.actionName === 'delete') onDelete?.(stop);
    if (event.nativeEvent.actionName === 'activate') onPress(stop);
  };

  return (
    <Pressable
      testID={testID ?? `stop-row-${stop.id}`}
      accessibilityRole="button"
      accessibilityLabel={stopRowLabel(t, stop, gone)}
      accessibilityHint={t('stopSearch.rowHint')}
      accessibilityActions={onDelete ? [{ name: 'activate' }, { name: 'delete', label: t('common.delete') }] : undefined}
      onAccessibilityAction={onDelete ? onAction : undefined}
      onPress={() => onPress(stop)}
      onLongPress={onDelete ? () => onDelete(stop) : undefined}
      android_ripple={{ color: palette.text, foreground: true }}
      style={({ pressed }) => [
        styles.row,
        { borderBottomColor: palette.border },
        pressed && { backgroundColor: palette.surface },
      ]}>
      <View style={styles.main}>
        <View style={styles.titleRow}>
          <AppText variant="titleMedium" numberOfLines={2} ellipsizeMode="tail" style={styles.flex}>
            {stop.name}
          </AppText>
          <Icon name="chevronRight" size={24} color={palette.textSecondary} />
        </View>
        <View style={styles.wrapRow}>
          {stop.ars_id ? (
            <AppText variant="labelLarge" tabular style={styles.ars}>
              {stop.ars_id}
            </AppText>
          ) : (
            <AppText variant="bodyMedium" color="textSecondary">
              {t('stopInfo.arsNone')}
            </AppText>
          )}
          {stop.direction ? (
            <AppText variant="bodyMedium" color="textSecondary" numberOfLines={2} style={styles.shrink}>
              {`${t('common.separator').trimStart()}${t('route.toward', { name: stop.direction })}`}
            </AppText>
          ) : null}
        </View>
        {gone ? (
          <AppText variant="bodyMedium" color="warning">
            {t('stopInfo.gone')}
          </AppText>
        ) : stop.routes && stop.routes.length > 0 ? (
          <View style={styles.wrapRow}>
            {stop.routes.map((r) => (
              <View key={r.id} style={[styles.chip, { backgroundColor: palette.surface }]}>
                <AppText variant="labelMedium">{r.name}</AppText>
              </View>
            ))}
            {more > 0 ? (
              <AppText variant="bodySmall" color="textSecondary">
                {t('stopInfo.moreRoutes', { count: more })}
              </AppText>
            ) : null}
          </View>
        ) : null}
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  row: {
    minHeight: 72,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  main: { gap: Spacing.xs },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm },
  flex: { flex: 1 },
  shrink: { flexShrink: 1 },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 4 },
  ars: { fontWeight: '600' },
  chip: { borderRadius: Radius.sm, paddingHorizontal: 6, paddingVertical: 2 },
});
