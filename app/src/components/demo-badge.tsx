import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { useHealth } from '@/api/queries';
import { isDemoMode } from '@/api/types';
import { Radius, Spacing, usePalette } from '@/constants/theme';

import { Icon } from './icon';
import { AppText } from './text';

/** "Demo data" badge, shown when /health.mode is dummy or replay (D5, FR-22, AC-NF-5). */
export function DemoBadge() {
  const health = useHealth();
  if (!isDemoMode(health.data?.mode)) return null;
  return <DemoBadgeView />;
}

export function DemoBadgeView() {
  const { t } = useTranslation();
  const palette = usePalette();
  return (
    <View
      testID="demo-badge"
      accessible
      accessibilityLabel={t('demo.a11y')}
      style={[styles.badge, { backgroundColor: palette.warningContainer }]}>
      <Icon name="info" size={16} color={palette.warning} />
      <AppText variant="labelMedium" color="warning">
        {t('demo.badge')}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    alignSelf: 'flex-start',
    paddingHorizontal: 6,
    paddingVertical: 2,
    minHeight: 20,
    borderRadius: Radius.sm,
  },
});
