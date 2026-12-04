import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button } from '@/components/button';
import { Icon } from '@/components/icon';
import { AppText } from '@/components/text';
import { Radius, Spacing, usePalette } from '@/constants/theme';

import type { LocalAlert } from './alerts-store';

/** Home "active alerts" card (03 §4 S01): status as text (active / sent / expired). */
export function AlertCard({
  item,
  onPress,
  onCancel,
  cancelling,
}: {
  item: LocalAlert;
  onPress: () => void;
  onCancel: () => void;
  cancelling?: boolean;
}) {
  const { t } = useTranslation();
  const palette = usePalette();
  const a = item.alert;
  const status =
    a.status === 'active'
      ? t('alert.statusActive')
      : a.status === 'triggered'
        ? t('alert.statusTriggered')
        : t('alert.statusExpired');
  const stop = a.ars_id ? `${a.stop_name} (${a.ars_id})` : a.stop_name;
  const minutes = t('alert.cardMinutes', { min: a.minutes_before });
  const separator = t('common.separator');

  return (
    <View testID={`alert-card-${a.id}`} style={[styles.card, { backgroundColor: palette.surface }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[a.route_name, stop, minutes, status].join(', ')}
        accessibilityHint={t('alert.cardHint')}
        onPress={onPress}
        style={styles.main}>
        <View style={styles.titleRow}>
          <Icon name="bell" size={20} color={a.status === 'active' ? palette.success : palette.textSecondary} />
          <AppText variant="titleMedium" style={styles.flex} numberOfLines={2}>
            {a.route_name}
            {separator}
            {stop}
          </AppText>
        </View>
        <AppText variant="bodyMedium" color="textSecondary">
          {minutes}
          {separator}
          <AppText variant="bodyMedium" color={a.status === 'active' ? 'success' : 'textSecondary'}>
            {status}
          </AppText>
        </AppText>
      </Pressable>
      {a.status === 'active' ? (
        <View style={styles.actions}>
          <Button
            testID={`alert-card-cancel-${a.id}`}
            variant="outlined"
            label={t('alert.cancel')}
            loading={cancelling}
            onPress={onCancel}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: Radius.lg, padding: Spacing.lg, gap: Spacing.sm },
  main: { gap: Spacing.xs, minHeight: 48 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  flex: { flex: 1 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end' },
});
