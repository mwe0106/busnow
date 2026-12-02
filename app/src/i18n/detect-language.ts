import { LANGUAGES, type Language } from './resources';

type LocaleLike = { languageCode?: string | null; languageTag?: string | null };

/**
 * First device language we support, English otherwise (FR-16, 01 A2). Uses the language code, so
 * zh-Hans, zh-Hant, zh-TW and zh-HK all become `zh` (simplified only in V1).
 */
export function detectLanguage(locales: readonly LocaleLike[]): Language {
  for (const locale of locales) {
    const code = (locale.languageCode ?? locale.languageTag?.split(/[-_]/)[0] ?? '').toLowerCase();
    if ((LANGUAGES as string[]).includes(code)) return code as Language;
  }
  return 'en';
}
