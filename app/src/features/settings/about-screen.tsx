import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText } from '@/components/text';
import { Spacing, usePalette } from '@/constants/theme';

/** Main runtime dependencies and their licenses (names are product names, not translated). */
export const OPEN_SOURCE = [
  ['React', 'MIT'],
  ['React Native', 'MIT'],
  ['Expo', 'MIT'],
  ['Expo Router', 'MIT'],
  ['TanStack Query', 'MIT'],
  ['FlashList', 'MIT'],
  ['i18next / react-i18next', 'MIT'],
  ['react-native-svg', 'MIT'],
  ['React Native Async Storage', 'MIT'],
  ['React Native NetInfo', 'MIT'],
  ['Material Design Icons', 'Apache-2.0'],
] as const;

/** S07: data source attribution (KOGL Type 1), demo data notice, open source list. */
export function AboutScreen() {
  const { t } = useTranslation();
  const palette = usePalette();
  return (
    <SafeAreaView edges={['bottom']} style={[styles.screen, { backgroundColor: palette.background }]}>
      <ScrollView contentContainerStyle={styles.body}>
        <View style={styles.section}>
          <AppText variant="titleMedium" accessibilityRole="header">
            {t('about.busInfo')}
          </AppText>
          <AppText variant="bodyLarge">{t('about.busInfoBody')}</AppText>
          <AppText variant="bodyLarge">{t('about.license')}</AppText>
        </View>
        <View style={styles.section}>
          <AppText variant="titleMedium" accessibilityRole="header">
            {t('about.demoTitle')}
          </AppText>
          <AppText variant="bodyLarge">{t('about.demoBody')}</AppText>
        </View>
        <View style={styles.section}>
          <AppText variant="titleMedium" accessibilityRole="header">
            {t('about.ossTitle')}
          </AppText>
          {OPEN_SOURCE.map(([name, license]) => (
            <AppText key={name} variant="bodyMedium">
              {name} — {license}
            </AppText>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: { padding: Spacing.lg, gap: Spacing.xl },
  section: { gap: Spacing.sm },
});
