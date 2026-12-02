import i18n from '@/i18n';
import { formatArrival } from '@/features/stop-arrivals/format-arrival';

const t = i18n.t.bind(i18n);

describe('arrival wording (03 §6-5)', () => {
  it('59 s is "soon", 60 s is 1 min [AC-03-2]', async () => {
    await i18n.changeLanguage('ko');
    expect(formatArrival(t, { eta_seconds: 59, stops_away: 1 })).toBe('곧 도착 · 1정거장 전');
    expect(formatArrival(t, { eta_seconds: 60, stops_away: 0 })).toBe('1분 후');
    expect(formatArrival(t, { eta_seconds: 179, stops_away: null })).toBe('2분 후');
  });

  it.each([
    ['ko', '3분 후 · 2정거장 전', '1시간 5분 후', '곧 도착', '도착 정보 없음', '1정거장 전'],
    ['en', 'Arriving in 3 min · 2 stops away', 'Arriving in 1 h 5 min', 'Arriving soon', 'No arrival info', '1 stop away'],
    ['ja', '3分後・あと2停留所', '1時間5分後', 'まもなく到着', '到着情報なし', 'あと1停留所'],
    ['zh', '3分钟后 · 还有2站', '1小时5分钟后', '即将到站', '暂无到站信息', '还有1站'],
  ])('%s matches the design table', async (lang, combined, hours, soon, unknown, oneStop) => {
    await i18n.changeLanguage(lang);
    expect(formatArrival(t, { eta_seconds: 192, stops_away: 2 })).toBe(combined);
    expect(formatArrival(t, { eta_seconds: 3900, stops_away: 0 })).toBe(hours);
    expect(formatArrival(t, { eta_seconds: 0, stops_away: 0 })).toBe(soon);
    expect(formatArrival(t, { eta_seconds: null, stops_away: null })).toBe(unknown);
    expect(formatArrival(t, { eta_seconds: null, stops_away: 1 })).toBe(oneStop);
  });
});
