import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import type { Bus, Stop } from '@/api/types';
import { Icon } from '@/components/icon';
import { AppText } from '@/components/text';
import { Spacing, usePalette } from '@/constants/theme';

import { busA11yLabel } from './bus-a11y';
import { BusDot, BusLine } from './bus-line';

type Props = {
  stop: Stop;
  buses: Bus[];
  /** Content key of `buses`; memo compares this instead of the array (NFR-04). */
  busKey: string;
  routeName: string;
  stops: Stop[];
  isFirst: boolean;
  isLast: boolean;
  highlighted: boolean;
  alertOn: boolean;
  stale: boolean;
  onPressStop: (stop: Stop) => void;
  onPressBus: (bus: Bus) => void;
};

function StopRowImpl({
  stop,
  buses,
  routeName,
  stops,
  isFirst,
  isLast,
  highlighted,
  alertOn,
  stale,
  onPressStop,
  onPressBus,
}: Props) {
  const { t } = useTranslation();
  const palette = usePalette();
  const stopped = buses.filter((b) => b.at_stop);
  const moving = buses.filter((b) => !b.at_stop);
  const sub = [stop.ars_id, stop.direction ? t('route.toward', { name: stop.direction }) : null]
    .filter(Boolean)
    .join(t('common.separator'));
  const label = [
    t('route.seqLabel', { seq: stop.seq }),
    stop.name,
    stop.ars_id ? t('route.arsLabel', { ars: stop.ars_id }) : null,
    stop.direction ? t('route.toward', { name: stop.direction }) : null,
    ...buses.map((b) => busA11yLabel(t, routeName, b, stops)),
    alertOn ? t('route.alertOn') : null,
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <View
      testID={`stop-row-${stop.seq}`}
      style={[
        styles.row,
        highlighted && { backgroundColor: palette.accentContainer, borderStartColor: palette.accent, borderStartWidth: 4 },
      ]}>
      <View style={styles.track} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <View
          style={[
            styles.line,
            { backgroundColor: palette.textSecondary },
            isFirst && styles.lineFirst,
            isLast && styles.lineLast,
          ]}
        />
        <View style={styles.dotSlot}>
          {stopped.length > 0 ? (
            <BusDot stale={stale} lastBus={stopped[0].is_last_bus} />
          ) : (
            <View
              testID={stop.is_turning_point ? 'turning-dot' : undefined}
              style={[
                styles.dot,
                { borderColor: stop.is_turning_point ? palette.warning : palette.textSecondary, backgroundColor: palette.background },
                stop.is_turning_point && styles.diamond,
              ]}
            />
          )}
        </View>
        {moving.length > 0 ? (
          <View style={styles.movingSlot}>
            <BusDot stale={stale} lastBus={moving[0].is_last_bus} />
          </View>
        ) : null}
      </View>
      <View style={styles.content}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityHint={t('route.stopHint')}
          accessibilityState={{ selected: highlighted }}
          onPress={() => onPressStop(stop)}
          style={styles.stopPress}>
          <View style={styles.titleRow}>
            <AppText variant="bodyMedium" color="textSecondary" tabular>
              {stop.seq}
            </AppText>
            <AppText variant="titleMedium" style={styles.flex} numberOfLines={2} ellipsizeMode="tail">
              {stop.name}
            </AppText>
            {alertOn ? <Icon name="bell" size={20} color={palette.success} /> : null}
          </View>
          {sub ? (
            <AppText variant="bodyMedium" color="textSecondary">
              {sub}
            </AppText>
          ) : null}
        </Pressable>
        {buses.map((bus) => (
          <BusLine key={bus.vehicle_id} bus={bus} routeName={routeName} stops={stops} stale={stale} onPress={onPressBus} />
        ))}
      </View>
    </View>
  );
}

/** Stop row (03 §3-3). Re-renders only when its own buses, highlight, alert or stale flag change. */
export const StopRow = memo(StopRowImpl, (a, b) => {
  return (
    a.stop === b.stop &&
    a.busKey === b.busKey &&
    a.highlighted === b.highlighted &&
    a.alertOn === b.alertOn &&
    a.stale === b.stale &&
    a.routeName === b.routeName &&
    a.isFirst === b.isFirst &&
    a.isLast === b.isLast &&
    a.onPressStop === b.onPressStop &&
    a.onPressBus === b.onPressBus
  );
});

export function TurningDivider() {
  const { t } = useTranslation();
  const palette = usePalette();
  return (
    <View testID="turning-divider" style={styles.turning} accessible accessibilityLabel={t('route.turning')}>
      <View style={[styles.turningLine, { backgroundColor: palette.warning }]} />
      <AppText variant="bodySmall" color="warning">
        {t('route.turning')}
      </AppText>
      <View style={[styles.turningLine, { backgroundColor: palette.warning }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', minHeight: 64, paddingEnd: Spacing.lg },
  track: { width: 48, alignItems: 'center' },
  line: { position: 'absolute', top: 0, bottom: 0, width: 4 },
  lineFirst: { top: 24 },
  lineLast: { bottom: undefined, height: 24 },
  dotSlot: { marginTop: 12, minHeight: 24, justifyContent: 'center', alignItems: 'center' },
  dot: { width: 12, height: 12, borderRadius: 6, borderWidth: 2 },
  diamond: { borderRadius: 1, transform: [{ rotate: '45deg' }] },
  movingSlot: { position: 'absolute', bottom: -12, zIndex: 1 },
  content: { flex: 1, paddingVertical: Spacing.sm },
  stopPress: { minHeight: 48, justifyContent: 'center', gap: 2 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  flex: { flex: 1 },
  turning: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    minHeight: 40,
    paddingHorizontal: Spacing.lg,
  },
  turningLine: { flex: 1, height: 2 },
});
