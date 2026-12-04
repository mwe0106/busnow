import i18n from '@/i18n';
import { formatKstTime, formatTimeForA11y, normalizeHm } from '@/lib/time-format';

describe('time formatting (KST, 24 h) [USA-31]', () => {
  it('formats fetched_at in KST regardless of the offset given', () => {
    expect(formatKstTime('2026-12-03T08:12:30+09:00')).toBe('08:12:30');
    expect(formatKstTime('2026-12-02T23:12:30Z')).toBe('08:12:30');
    expect(formatKstTime('2026-12-03T21:05:00+09:00', false)).toBe('21:05');
    expect(formatKstTime('garbage')).toBe('');
    expect(formatKstTime(null)).toBe('');
  });

  it.each([
    ['ko', '8시 12분 30초'],
    ['en', '8:12:30'],
    ['ja', '8時12分30秒'],
    ['zh', '8点12分30秒'],
  ])('screen-reader time in %s', async (lang, expected) => {
    await i18n.changeLanguage(lang);
    expect(formatTimeForA11y(i18n.t, '2026-12-03T08:12:30+09:00')).toBe(expected);
  });

  it('validates HH:MM', () => {
    expect(normalizeHm('04:10')).toBe('04:10');
    expect(normalizeHm('24:00')).toBeNull();
    expect(normalizeHm(null)).toBeNull();
  });
});
