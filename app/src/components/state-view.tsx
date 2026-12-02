import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { ApiError } from '@/api/client';
import { Spacing, usePalette } from '@/constants/theme';

/** Centered loading / message / error-with-retry block shared by every screen. */
export function StateView(
  props: { kind: 'loading' } | { kind: 'message'; text: string } | { kind: 'error'; error: unknown; onRetry: () => void },
) {
  const { t } = useTranslation();
  const palette = usePalette();

  if (props.kind === 'loading') {
    return (
      <View style={styles.center} testID="state-loading">
        <ActivityIndicator color={palette.accent} />
      </View>
    );
  }
  if (props.kind === 'message') {
    return (
      <View style={styles.center}>
        <Text style={[styles.text, { color: palette.textSecondary }]}>{props.text}</Text>
      </View>
    );
  }
  const code = props.error instanceof ApiError ? props.error.code : 'UNKNOWN';
  return (
    <View style={styles.center}>
      <Text style={[styles.text, { color: palette.danger }]}>{t(`error.${code}`)}</Text>
      <Pressable
        accessibilityRole="button"
        onPress={props.onRetry}
        style={[styles.button, { borderColor: palette.accent }]}>
        <Text style={{ color: palette.accent, fontWeight: '600' }}>{t('error.retry')}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.xl, gap: Spacing.md },
  text: { fontSize: 15, textAlign: 'center' },
  button: { borderWidth: 1, borderRadius: 8, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm },
});
