import AsyncStorage from '@react-native-async-storage/async-storage';

import i18n, { restoreLanguage, setLanguageSetting } from '@/i18n';
import { languageStore } from '@/i18n/language-store';
import { STORAGE_KEYS } from '@/lib/storage';

it('restores a saved ja after restart [AC-06-4]', async () => {
  await i18n.changeLanguage('ko');
  await AsyncStorage.setItem(STORAGE_KEYS.language, JSON.stringify({ version: 1, value: 'ja' }));
  languageStore.reset();
  await restoreLanguage();
  expect(i18n.language).toBe('ja');
});

it('saves the choice and switches immediately', async () => {
  languageStore.reset();
  await setLanguageSetting('zh');
  expect(i18n.language).toBe('zh');
  await Promise.resolve();
  expect(JSON.parse((await AsyncStorage.getItem(STORAGE_KEYS.language)) as string)).toEqual({ version: 1, value: 'zh' });
});
