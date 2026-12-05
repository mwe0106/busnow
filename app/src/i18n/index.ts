import { getLocales } from 'expo-localization';
import i18n, { changeLanguage, getFixedT } from 'i18next';
import { initReactI18next } from 'react-i18next';

import { detectLanguage } from './detect-language';
import { languageStore } from './language-store';
import { type Language, type LanguageSetting, resources } from './resources';

export { detectLanguage };

export function systemLanguage(): Language {
  try {
    return detectLanguage(getLocales());
  } catch {
    return 'en';
  }
}

export function resolveLanguage(setting: LanguageSetting): Language {
  return setting === 'system' ? systemLanguage() : setting;
}

// eslint-disable-next-line import/no-named-as-default-member -- i18next's documented setup
i18n.use(initReactI18next).init({
  resources: Object.fromEntries(
    Object.entries(resources).map(([lang, strings]) => [lang, { translation: strings }]),
  ),
  lng: systemLanguage(),
  fallbackLng: 'en',
  interpolation: { escapeValue: false }, // React already escapes
  returnNull: false,
});

/** Saves the choice and switches immediately, without a restart (SC-06, AC-06-3). */
export async function setLanguageSetting(setting: LanguageSetting): Promise<void> {
  languageStore.set(() => setting);
  await changeLanguage(resolveLanguage(setting));
}

/** Restores the saved language at startup (AC-06-4). */
export async function restoreLanguage(): Promise<void> {
  const setting = await languageStore.hydrate();
  const lang = resolveLanguage(setting);
  if (i18n.language !== lang) await changeLanguage(lang);
}

/**
 * Example stop name for the stop search hints. Stop names are shown in the Korean original in every
 * language (NFR-12), so the example is always the Korean name (03 §10-6 "e.g. 광화문, 01234").
 */
export function exampleStopName(): string {
  return getFixedT('ko')('stopSearch.exampleStop');
}

export default i18n;
