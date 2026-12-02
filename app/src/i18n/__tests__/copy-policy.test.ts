import i18n from '@/i18n';
import { resources } from '@/i18n/resources';

function entries(value: unknown, prefix = ''): [string, string][] {
  if (typeof value === 'string') return [[prefix, value]];
  return Object.entries(value as object).flatMap(([k, v]) => entries(v, prefix ? `${prefix}.${k}` : k));
}

describe('user-facing copy [USA-14] [USA-29]', () => {
  it.each(Object.keys(resources))('%s error/alert texts carry no technical words', (lang) => {
    const strings = resources[lang as keyof typeof resources];
    for (const [key, text] of entries({ error: strings.error, alert: strings.alert })) {
      expect({ key, text, bad: /HTTP|\b[45]\d\d\b|UPSTREAM|VALIDATION|null|undefined|Error|exception/.test(text) }).toEqual({
        key,
        text,
        bad: false,
      });
    }
  });

  it.each(Object.keys(resources))('%s has no empty strings', (lang) => {
    for (const [key, text] of entries(resources[lang as keyof typeof resources])) {
      expect({ key, empty: text.trim().length === 0 }).toEqual({ key, empty: false });
    }
  });

  it('English plurals use one/other', async () => {
    await i18n.changeLanguage('en');
    expect(i18n.t('arrival.stopsAway', { count: 1 })).toBe('1 stop away');
    expect(i18n.t('arrival.stopsAway', { count: 2 })).toBe('2 stops away');
  });
});
