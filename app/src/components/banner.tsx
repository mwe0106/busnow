import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { Spacing, usePalette } from '@/constants/theme';

import { Icon } from './icon';
import { AppText } from './text';

export type BannerKind = 'offline' | 'refreshFailed' | 'serviceEnded' | 'noneRunning';

/** Top status banner (03 §3-5). Announced once when it appears (polite live region). No close button. */
export function StatusBanner({ kind, time, firstBus }: { kind: BannerKind; time?: string; firstBus?: string | null }) {
  const { t } = useTranslation();
  const palette = usePalette();
  const config = {
    offline: {
      testID: 'banner-offline',
      bg: palette.warningContainer,
      icon: 'cloudOff' as const,
      iconColor: palette.warning,
      text: time ? t('status.offline', { time }) : t('status.offlineNoTime'),
    },
    refreshFailed: {
      testID: 'banner-refresh-failed',
      bg: palette.dangerContainer,
      icon: 'warning' as const,
      iconColor: palette.danger,
      text: t('status.refreshFailed', { time: time ?? '--:--' }),
    },
    serviceEnded: {
      testID: 'banner-service-ended',
      bg: palette.surface,
      icon: 'info' as const,
      iconColor: palette.textSecondary,
      text: firstBus ? t('status.serviceEnded', { time: firstBus }) : t('status.serviceEndedNoTime'),
    },
    // S08: no route at this stop has a bus coming; first-bus times are on each row (03 §10-3-2).
    noneRunning: {
      testID: 'banner-none-running',
      bg: palette.surface,
      icon: 'schedule' as const,
      iconColor: palette.textSecondary,
      text: t('board.noneRunning'),
    },
  }[kind];

  return (
    <View
      testID={config.testID}
      style={[styles.banner, { backgroundColor: config.bg }]}
      accessible
      accessibilityLiveRegion="polite"
      accessibilityLabel={config.text}>
      <Icon name={config.icon} size={20} color={config.iconColor} />
      <AppText variant="bodyMedium" style={styles.text}>
        {config.text}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    minHeight: 48,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.lg,
  },
  text: { flex: 1 },
});
