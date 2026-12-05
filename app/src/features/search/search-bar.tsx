import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { AppText, AppTextInput } from '@/components/text';
import { SEARCH_MAX_LENGTH } from '@/constants/validation';
import { Radius, Spacing, TOUCH_TARGET, Typography, usePalette } from '@/constants/theme';

/**
 * Line under the field (03 §10-1): `helper` = always-on hint, `info` = guidance that is not an error
 * (H18), `error` = invalid input (danger color + 2 px border). Read once when it changes.
 */
export type SearchMessage = { tone: 'helper' | 'info' | 'error'; text: string };

/** Search field (03 §3-2): label separate from placeholder, clear button 48, inline message. */
export function SearchBar({
  value,
  onChange,
  placeholder,
  label,
  autoCapitalize = 'characters',
  message,
}: {
  value: string;
  onChange: (text: string) => void;
  placeholder: string;
  label: string;
  autoCapitalize?: 'characters' | 'none';
  message?: SearchMessage | null;
}) {
  const { t } = useTranslation();
  const palette = usePalette();
  const invalid = message?.tone === 'error';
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
          placeholder={placeholder}
          placeholderTextColor={palette.textSecondary}
          maxLength={SEARCH_MAX_LENGTH}
          autoCorrect={false}
          autoCapitalize={autoCapitalize}
          returnKeyType="search"
          accessibilityLabel={label}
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
      {message ? (
        <View
          style={styles.messageRow}
          testID={message.tone === 'error' ? 'search-error' : 'search-help'}
          accessible
          accessibilityLiveRegion="polite">
          {message.tone === 'error' ? <Icon name="warning" size={16} color={palette.danger} /> : null}
          {message.tone === 'info' ? <Icon name="info" size={16} color={palette.textSecondary} /> : null}
          <AppText
            variant="bodySmall"
            color={message.tone === 'error' ? 'danger' : message.tone === 'info' ? 'text' : 'textSecondary'}
            style={styles.shrink}>
            {message.text}
          </AppText>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.md, paddingBottom: Spacing.sm, gap: Spacing.xs },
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
  messageRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  shrink: { flexShrink: 1 },
});
