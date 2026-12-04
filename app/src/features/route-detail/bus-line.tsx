import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import type { Bus, Stop } from '@/api/types';
import { CongestionBadge, LastBusBadge, LowFloorBadge } from '@/components/badges';
import { Icon } from '@/components/icon';
import { AppText } from '@/components/text';
import { Radius, Spacing, TOUCH_TARGET, usePalette } from '@/constants/theme';

import { busA11yLabel } from './bus-a11y';
import { plateTail } from './build-stop-items';

/** Bus circle: filled accent, or hollow textSecondary outline when data is outdated (03 §6-4). */
export function BusDot({ stale, size = 24, lastBus }: { stale: boolean; size?: number; lastBus?: boolean }) {
  const palette = usePalette();
  return (
    <View
      testID={stale ? 'bus-dot-stale' : 'bus-dot'}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[
        {
          width: size,
          height: size,
          borderRadius: lastBus ? Radius.sm : size / 2,
          alignItems: 'center',
          justifyContent: 'center',
          borderWidth: 2,
        },
        stale
          ? { backgroundColor: palette.background, borderColor: palette.textSecondary }
          : { backgroundColor: palette.accent, borderColor: palette.background },
      ]}>
      <Icon name="bus" size={size * 0.6} color={stale ? palette.textSecondary : palette.onAccent} />
    </View>
  );
}

/** One bus info line under a stop (03 §6-1). Its own button → bus sheet (FR-09). */
export const BusLine = memo(function BusLine({
  bus,
  routeName,
  stops,
  stale,
  onPress,
}: {
  bus: Bus;
  routeName: string;
  stops: Stop[];
  stale: boolean;
  onPress: (bus: Bus) => void;
}) {
  const { t } = useTranslation();
  const tail = plateTail(bus.plate_no);
  return (
    <Pressable
      testID={`bus-icon-${bus.vehicle_id}`}
      accessibilityRole="button"
      accessibilityLabel={busA11yLabel(t, routeName, bus, stops)}
      onPress={() => onPress(bus)}
      style={styles.line}>
      <BusDot stale={stale} size={20} lastBus={bus.is_last_bus} />
      <AppText variant="bodyMedium" tabular>
        {tail ?? t('bus.noPlate')}
      </AppText>
      <CongestionBadge level={bus.congestion} />
      {bus.low_floor ? <LowFloorBadge /> : null}
      {bus.is_last_bus ? <LastBusBadge /> : null}
      <AppText variant="bodyMedium" color="textSecondary">
        {bus.at_stop ? t('bus.atStop') : t('bus.moving')}
      </AppText>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  line: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.sm,
    minHeight: TOUCH_TARGET,
    paddingVertical: Spacing.xs,
  },
});
