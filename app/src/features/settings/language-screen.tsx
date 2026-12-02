import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { AppText } from '@/components/text';
import { Spacing, usePalette } from '@/constants/theme';
import { setLanguageSetting } from '@/i18n';
import { useLanguageSetting } from '@/i18n/language-store';
import { LANGUAGE_SETTINGS, type LanguageSetting } from '@/i18n/resources';

/** S06: each language in its own language; selection applies immediately and is saved (AC-06-3·06-4). */
export function LanguageScreen({ onChanged }: { onChanged?: (setting: LanguageSetting) => void }) {
  const { t } = useTranslation();
  const palette = usePalette();
  const current = useLanguageSetting();
  return (
    <SafeAreaView edges={['bottom']} style={[styles.screen, { backgroundColor: palette.background }]}>
      <ScrollView accessibilityRole="radiogroup">
        {LANGUAGE_SETTINGS.map((setting) => {
          const selected = setting === current;
          const label = setting === 'system' ? t('language.system') : t(`languageName.${setting}`);
          return (
            <Pressable
              key={setting}
              testID={`language-option-${setting}`}
              accessibilityRole="radio"
              accessibilityLabel={label}
              accessibilityLanguage={setting === 'system' ? undefined : setting}
              accessibilityState={{ selected, checked: selected }}
              onPress={async () => {
                await setLanguageSetting(setting);
                onChanged?.(setting);
              }}
              style={[styles.row, { borderBottomColor: palette.border }]}>
              <AppText variant="bodyLarge" style={styles.flex}>
                {label}
              </AppText>
              {selected ? <Icon name="check" size={24} color={palette.accent} /> : null}
            </Pressable>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    paddingHorizontal: Spacing.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  flex: { flex: 1 },
});
