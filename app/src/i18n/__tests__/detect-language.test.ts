import { detectLanguage } from '@/i18n/detect-language';

describe('device language detection [USA-31]', () => {
  it('zh-Hans → zh [AC-06-1]', () => {
    expect(detectLanguage([{ languageCode: 'zh', languageTag: 'zh-Hans-CN' }])).toBe('zh');
  });
  it('fr → en [AC-06-2]', () => {
    expect(detectLanguage([{ languageCode: 'fr', languageTag: 'fr-FR' }])).toBe('en');
  });
  it.each([
    [[{ languageCode: 'zh', languageTag: 'zh-TW' }], 'zh'],
    [[{ languageCode: 'zh', languageTag: 'zh-HK' }], 'zh'],
    [[{ languageCode: 'ja', languageTag: 'ja-JP' }], 'ja'],
    [[{ languageCode: 'ko', languageTag: 'ko-KR' }], 'ko'],
    [[{ languageCode: 'fr' }, { languageCode: 'ja' }], 'ja'],
    [[{ languageCode: null, languageTag: 'en-US' }], 'en'],
    [[], 'en'],
  ])('%p → %s', (locales, expected) => {
    expect(detectLanguage(locales)).toBe(expected);
  });
});
