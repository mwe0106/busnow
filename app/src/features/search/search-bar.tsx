import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { AppText, AppTextInput } from '@/components/text';
import { SEARCH_MAX_LENGTH } from '@/constants/validation';
import { Radius, Spacing, TOUCH_TARGET, Typography, usePalette } from '@/constants/theme';

/** Search field (03 §3-2): label separate from placeholder, clear button 48, inline error. */
export function SearchBar({
  value,
  onChange,
  invalid,
}: {
  value: string;
  onChange: (text: string) => void;
  invalid: boolean;
}) {
  const { t } = useTranslation();
  const palette = usePalette();
  return (
    <View style={styles.wrap}>
      <View
        style={[
          styles.field,
          {
            backgroundColor: palette.background,
            borderColor: invalid ? palette.danger : palette.borderStrong,
            borderWidth: invalid ? 2 : 1,
          },
        ]}>
        <Icon name="search" size={20} color={palette.textSecondary} />
        <AppTextInput
          testID="search-input"
          value={value}
          onChangeText={onChange}
          placeholder={t('search.placeholder')}
          placeholderTextColor={palette.textSecondary}
          maxLength={SEARCH_MAX_LENGTH}
          autoCorrect={false}
          autoCapitalize="characters"
          returnKeyType="search"
          accessibilityLabel={t('search.label')}
          style={[styles.input, Typography.bodyLarge, { color: palette.text }]}
        />
        {value.length > 0 ? (
          <Pressable
            testID="search-clear"
            accessibilityRole="button"
            accessibilityLabel={t('search.clear')}
            onPress={() => onChange('')}
            style={styles.clear}>
            <Icon name="close" size={20} color={palette.textSecondary} />
          </Pressable>
        ) : null}
      </View>
      {invalid ? (
        <View style={styles.errorRow} testID="search-error" accessible accessibilityLiveRegion="polite">
          <Icon name="warning" size={16} color={palette.danger} />
          <AppText variant="bodySmall" color="danger">
            {t('search.invalidChars')}
          </AppText>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.lg, paddingBottom: Spacing.sm, gap: Spacing.xs },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 52,
    borderRadius: Radius.md,
    paddingStart: Spacing.md,
    gap: Spacing.sm,
  },
  input: { flex: 1, minHeight: TOUCH_TARGET, paddingVertical: Spacing.sm },
  clear: { minWidth: TOUCH_TARGET, minHeight: TOUCH_TARGET, alignItems: 'center', justifyContent: 'center' },
  errorRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
});
