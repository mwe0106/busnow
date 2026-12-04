import Constants from 'expo-constants';
import { type Href, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Linking, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useHealth } from '@/api/queries';
import { isDemoMode } from '@/api/types';
import { Button } from '@/components/button';
import { usePalette } from '@/constants/theme';
import { resolveLanguage } from '@/i18n';
import { useLanguageSetting } from '@/i18n/language-store';

import { ListItem } from './list-item';
import { useNotificationPermission } from './use-notification-permission';

/** S04 settings: language, notification permission, data source, data mode, version. */
export function SettingsScreen() {
  const { t } = useTranslation();
  const palette = usePalette();
  const router = useRouter();
  const setting = useLanguageSetting();
  const permission = useNotificationPermission();
  const health = useHealth();

  const languageValue =
    setting === 'system'
      ? t('settings.languageSystem', { lang: t(`languageName.${resolveLanguage('system')}`) })
      : t(`languageName.${setting}`);
  const permissionValue =
    permission === 'granted'
      ? t('settings.permissionGranted')
      : permission === 'denied'
        ? t('settings.permissionDenied')
        : permission === 'undetermined'
          ? t('settings.permissionUndetermined')
          : '';
  const mode = health.data?.mode;
  const modeValue = mode ? (isDemoMode(mode) ? t('settings.modeDemo') : t('settings.modeLive')) : t('settings.modeUnknown');

  return (
    <SafeAreaView edges={['bottom']} style={[styles.screen, { backgroundColor: palette.background }]}>
      <ScrollView>
        <ListItem
          testID="settings-language"
          title={t('settings.language')}
          value={languageValue}
          onPress={() => router.push('/settings/language' as Href)}
        />
        <ListItem testID="settings-permission" title={t('settings.permission')} value={permissionValue}>
          {permission !== null && permission !== 'granted' ? (
            <Button
              testID="open-os-settings"
              variant="outlined"
              fullWidth
              label={t('alert.openSettings')}
              onPress={() => void Linking.openSettings()}
            />
          ) : null}
        </ListItem>
        <ListItem
          testID="settings-about"
          title={t('settings.about')}
          value={t('settings.aboutValue')}
          onPress={() => router.push('/settings/about' as Href)}
        />
        <ListItem testID="settings-data-mode" title={t('settings.dataMode')} value={modeValue} />
        <ListItem title={t('settings.version')} value={Constants.expoConfig?.version ?? '1.0.0'} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({ screen: { flex: 1 } });
