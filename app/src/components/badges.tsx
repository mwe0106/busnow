import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { type Congestion, type RouteType } from '@/api/types';
import {
  CongestionBars,
  CongestionColor,
  Radius,
  RouteTypeColor,
  Spacing,
  usePalette,
  useScheme,
} from '@/constants/theme';

import { Icon } from './icon';
import { AppText } from './text';

/** i18n key of a congestion level (very_crowded → veryCrowded). */
export function congestionKey(level: Congestion): string {
  return level === 'very_crowded' ? 'congestion.veryCrowded' : `congestion.${level}`;
}

/** Route type: colored badge with its name as text (never color alone — WCAG 1.4.1). */
export function RouteTypeBadge({ type }: { type: RouteType }) {
  const { t } = useTranslation();
  const color = RouteTypeColor[type] ?? RouteTypeColor.other;
  return (
    <View
      style={[styles.badge, { backgroundColor: color.bg }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants">
      <AppText variant="labelMedium" style={{ color: color.fg }}>
        {t(`routeType.${type}`)}
      </AppText>
    </View>
  );
}

/** Four bars (filled count = level) + label in `text` color (03 §2-4). */
export function CongestionBadge({ level }: { level: Congestion }) {
  const { t } = useTranslation();
  const scheme = useScheme();
  const color = CongestionColor[scheme][level] ?? CongestionColor[scheme].unknown;
  const filled = CongestionBars[level] ?? 0;
  return (
    <View
      style={styles.row}
      accessible
      accessibilityLabel={t('bus.a11yCongestion', { level: t(congestionKey(level)) })}>
      <View style={styles.bars} testID={`congestion-bars-${filled}`}>
        {[0, 1, 2, 3].map((i) => (
          <View
            key={i}
            style={[
              styles.bar,
              i < filled
                ? { backgroundColor: color }
                : { borderColor: color, borderWidth: 1, borderStyle: level === 'unknown' ? 'dashed' : 'solid' },
            ]}
          />
        ))}
      </View>
      <AppText variant="bodyMedium" color="text">
        {t(congestionKey(level))}
      </AppText>
    </View>
  );
}

export function LastBusBadge() {
  const { t } = useTranslation();
  const palette = usePalette();
  return (
    <View style={[styles.badge, { backgroundColor: palette.danger }]}>
      <AppText variant="labelMedium" style={{ color: palette.onAccent }}>
        {t('bus.lastBus')}
      </AppText>
    </View>
  );
}

export function LowFloorBadge() {
  const { t } = useTranslation();
  const palette = usePalette();
  return (
    <View
      style={[styles.badge, styles.row, { backgroundColor: palette.surface, borderColor: palette.borderStrong, borderWidth: 1 }]}
      accessible
      accessibilityLabel={t('bus.a11yLowFloor')}>
      <Icon name="accessible" size={16} color={palette.text} />
      <AppText variant="labelMedium">{t('bus.lowFloor')}</AppText>
    </View>
  );
}

/** "Outdated" marker next to a time when data could not be refreshed (03 §6-4). */
export function StaleBadge() {
  const { t } = useTranslation();
  const palette = usePalette();
  return (
    <View style={[styles.badge, { backgroundColor: palette.surface }]} testID="stale-badge">
      <AppText variant="labelMedium" color="textSecondary">
        {t('bus.stale')}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    minHeight: 20,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: Radius.sm,
    alignSelf: 'flex-start',
    justifyContent: 'center',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, flexWrap: 'wrap' },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 2 },
  bar: { width: 4, height: 12, borderRadius: 1 },
});
