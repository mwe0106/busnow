import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, screen } from '@testing-library/react-native';

import i18n from '@/i18n';
import { alertsStore } from '@/features/alerts/alerts-store';
import { favoriteStopsStore } from '@/features/favorites/favorite-stops-store';
import { favoritesStore } from '@/features/favorites/favorites-store';
import { recentStopsStore } from '@/features/favorites/recent-stops-store';
import { recentStore } from '@/features/favorites/recent-store';
import { SearchScreen } from '@/features/search/search-screen';
import { searchTabStore } from '@/features/search/search-tab-store';
import { STORAGE_KEYS } from '@/lib/storage';
import { callCount, fetchMock, installFetchMock, mockApi } from '@/test-utils/api-mock';
import { router } from '@/test-utils/expo-router-mock';
import { alert, FETCHED_AT, health, route472 } from '@/test-utils/fixtures';
import { renderWithProviders } from '@/test-utils/render';
import { gangnamStops, stop90001 } from '@/test-utils/stop-fixtures';

jest.mock('expo-router', () => require('@/test-utils/expo-router-mock'));

installFetchMock();

async function type(text: string, wait = 300) {
  await fireEvent.changeText(screen.getByTestId('search-input'), text);
  await act(async () => {
    jest.advanceTimersByTime(wait);
  });
}

async function flush() {
  for (let i = 0; i < 4; i += 1) {
    await act(async () => {
      jest.advanceTimersByTime(0);
    });
  }
}

const selected = (id: string) => screen.getByTestId(id).props.accessibilityState?.selected;

beforeEach(async () => {
  jest.useFakeTimers();
  await i18n.changeLanguage('ko');
  await AsyncStorage.clear();
  favoritesStore.reset();
  recentStore.reset();
  favoriteStopsStore.reset();
  recentStopsStore.reset();
  searchTabStore.reset();
  alertsStore.reset();
  router.push.mockReset();
});
afterEach(() => {
  jest.useRealTimers();
  fetchMock.mockReset();
});

describe('S01 routes | stops tabs', () => {
  it('first run: Routes tab selected, route search unchanged [AC-08-1]', async () => {
    mockApi({ '/health': health('live'), '/routes': [route472] });
    await renderWithProviders(<SearchScreen />);
    expect(selected('tab-routes')).toBe(true);
    expect(selected('tab-stops')).toBe(false);
    expect(screen.getByRole('tab', { name: '노선 검색' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: '정류장 검색' })).toBeTruthy();
    expect(screen.getByLabelText('버스 번호 검색')).toBeTruthy();
    await type('47');
    expect(await screen.findByText('472')).toBeTruthy();
    expect(callCount('/routes?q=47')).toBe(1);
    expect(callCount('/stops')).toBe(0);
  });

  it('switching tabs keeps the input, saves the tab and shows stop hints [AC-09-2] [FR-27]', async () => {
    mockApi({ '/health': health('live') });
    await renderWithProviders(<SearchScreen />);
    await fireEvent.press(screen.getByTestId('tab-stops'));
    expect(selected('tab-stops')).toBe(true);
    expect(screen.getByLabelText('정류장 이름 또는 번호 검색')).toBeTruthy();
    expect(screen.getByTestId('search-input').props.placeholder).toBe('정류장 이름 또는 번호 5자리');
    expect(screen.getByText('예: 광화문, 01234 · 번호는 표지판의 5자리')).toBeTruthy();
    expect(screen.getByText('정류장 이름이나 표지판의 5자리 번호를 입력해 보세요')).toBeTruthy();
    await act(async () => {
      jest.advanceTimersByTime(0);
    });
    expect(JSON.parse((await AsyncStorage.getItem(STORAGE_KEYS.searchTab)) ?? 'null')).toEqual({ version: 1, value: 'stops' });
  });

  it('restarts on the stops tab with favorite stops, no request from home (offline too) [AC-09-2]', async () => {
    await AsyncStorage.setItem(STORAGE_KEYS.searchTab, JSON.stringify({ version: 1, value: 'stops' }));
    await AsyncStorage.setItem(
      STORAGE_KEYS.favoriteStops,
      JSON.stringify({ version: 1, items: [{ stop: gangnamStops[0], addedAt: FETCHED_AT, stale: false }] }),
    );
    await Promise.all([searchTabStore.hydrate(), favoriteStopsStore.hydrate()]);
    mockApi({ '/health': health('live') });
    await renderWithProviders(<SearchScreen />);
    await flush();
    expect(selected('tab-stops')).toBe(true);
    expect(screen.getByTestId('favorite-stops-section')).toBeTruthy();
    expect(screen.getByRole('button', { name: /^강남역, 정류장 번호 9 0 0 1 3, 강남공원 방면, 정차 노선 472, 9401$/ })).toBeTruthy();
    expect(callCount('/stops')).toBe(0);
  });

  it('90001 → one request after 300 ms, row with name, stop number and direction [AC-08-2]', async () => {
    mockApi({ '/health': health('dummy'), '/stops': [stop90001] });
    await renderWithProviders(<SearchScreen />);
    await fireEvent.press(screen.getByTestId('tab-stops'));
    await type('90001', 299);
    expect(callCount('/stops?q=90001')).toBe(0);
    await act(async () => jest.advanceTimersByTime(1));
    expect(await screen.findByText('서울역버스환승센터')).toBeTruthy();
    expect(screen.getByText('90001')).toBeTruthy();
    expect(screen.getByText('· 남대문로교회 방면')).toBeTruthy();
    expect(screen.getByText('정류장 검색 결과 1개').props.accessibilityLiveRegion).toBe('polite');
    expect(screen.getByRole('button', { name: /정류장 번호 9 0 0 0 1, 남대문로교회 방면, 정차 노선 05, 470, 6001, 9401$/ })).toBeTruthy();
    expect(callCount('/stops?q=90001')).toBe(1);
    await fireEvent.press(screen.getByTestId('stop-row-991000001'));
    expect(router.push).toHaveBeenCalledWith('/stops/991000001?ars=90001');
  });

  it('강남역 → 4 same-name rows told apart by stop number / direction; nulls handled [AC-08-3] [EX-15]', async () => {
    mockApi({ '/health': health('live'), '/stops': gangnamStops });
    await renderWithProviders(<SearchScreen />);
    await fireEvent.press(screen.getByTestId('tab-stops'));
    await type('강남역');
    expect(await screen.findByText('정류장 검색 결과 4개')).toBeTruthy();
    const labels = gangnamStops.map((s) => screen.getByTestId(`stop-row-${s.id}`).props.accessibilityLabel as string);
    expect(new Set(labels).size).toBe(4);
    expect(screen.getByText('번호 없음')).toBeTruthy();
    expect(labels[3]).toBe('강남역, 정류장 번호 없음');
    expect(callCount('/stops?q=%EA%B0%95%EB%82%A8%EC%97%AD')).toBe(1);
  });

  it('"서울 역" is sent without spaces', async () => {
    mockApi({ '/health': health('live'), '/stops': [stop90001] });
    await renderWithProviders(<SearchScreen />);
    await fireEvent.press(screen.getByTestId('tab-stops'));
    await type('서울 역');
    await screen.findByText('서울역버스환승센터');
    expect(callCount(`/stops?q=${encodeURIComponent('서울역')}`)).toBe(1);
  });

  it('472 on the stops tab → no request, "5 digits" hint + "Find route 472" → routes tab [AC-08-4]', async () => {
    mockApi({ '/health': health('live'), '/routes': [route472], '/stops': [] });
    await renderWithProviders(<SearchScreen />);
    await fireEvent.press(screen.getByTestId('tab-stops'));
    await type('472');
    expect(callCount('/stops')).toBe(0);
    expect(screen.getByTestId('search-help')).toBeTruthy();
    expect(screen.getByText('정류장 번호는 5자리예요')).toBeTruthy();
    const cross = screen.getByRole('button', { name: '노선 472 찾기' });
    expect(cross.props.accessibilityHint).toBe('노선 탭으로 바꿔 검색해요');
    await fireEvent.press(cross);
    expect(selected('tab-routes')).toBe(true);
    expect(screen.getByTestId('search-input').props.value).toBe('472');
    expect(await screen.findByText('검색 결과 1개')).toBeTruthy();
    expect(callCount('/routes?q=472')).toBe(1);
  });

  it('90001 on the routes tab with no route → "Find stop number 90001" → stops result [AC-08-5]', async () => {
    mockApi({ '/health': health('live'), '/routes': [], '/stops': [stop90001] });
    await renderWithProviders(<SearchScreen />);
    await type('90001');
    expect(await screen.findByText('"90001" 노선을 찾지 못했어요')).toBeTruthy();
    expect(screen.getByText('정류장 번호를 찾으시나요?')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('cross-to-stops'));
    expect(selected('tab-stops')).toBe(true);
    expect(await screen.findByText('서울역버스환승센터')).toBeTruthy();
    expect(callCount('/stops?q=90001')).toBe(1);
  });

  it.each([
    ['ko', '정류장 번호 99999를 찾지 못했어요', '표지판의 5자리 번호를 확인해 주세요', '“없는정류장” 정류장을 찾지 못했어요', '예: 광화문, 01234'],
    ['en', 'No stop with number 99999', 'Please check the 5-digit number on the stop sign', 'No stops named “없는정류장”', 'e.g. 광화문, 01234'],
    ['ja', '停留所番号 99999 が見つかりません', '標識の5桁の番号を確認してください', '「없는정류장」の停留所が見つかりません', '例: 광화문, 01234'],
    ['zh', '未找到编号为 99999 的站点', '请确认站牌上的5位编号', '未找到名为“없는정류장”的站点', '例：광화문、01234'],
  ])('no stop found, number vs name wording in %s [AC-08-6] [EX-13]', async (lang, ars, arsSub, name, nameSub) => {
    await i18n.changeLanguage(lang);
    mockApi({ '/health': health('live'), '/stops': [] });
    await renderWithProviders(<SearchScreen />);
    await fireEvent.press(screen.getByTestId('tab-stops'));
    await type('99999');
    expect(await screen.findByText(ars)).toBeTruthy();
    expect(screen.getByText(arsSub)).toBeTruthy();
    await type('없는정류장');
    expect(await screen.findByText(name)).toBeTruthy();
    expect(screen.getByText(nameSub)).toBeTruthy();
  });

  it('blank keeps the hint, one letter asks for two, no request [AC-08-7] [EX-14]', async () => {
    mockApi({ '/health': health('live'), '/stops': [] });
    await renderWithProviders(<SearchScreen />);
    await fireEvent.press(screen.getByTestId('tab-stops'));
    await type('   ');
    expect(screen.getByText('예: 광화문, 01234 · 번호는 표지판의 5자리')).toBeTruthy();
    await type('역');
    expect(screen.getByText('두 글자 이상 입력해 주세요')).toBeTruthy();
    expect(screen.queryByTestId('search-error')).toBeNull();
    await type('123456');
    expect(screen.getByTestId('search-error')).toBeTruthy();
    expect(screen.getByText('정류장 번호는 5자리예요')).toBeTruthy();
    await type('a-b');
    expect(screen.getByText('한글·영문·숫자만 입력해 주세요')).toBeTruthy();
    expect(callCount('/stops')).toBe(0);
  });

  it('home shows the selected tab list; alerts on both tabs [AC-09-9]', async () => {
    favoritesStore.reset([{ route: route472, addedAt: FETCHED_AT, stale: false }]);
    favoriteStopsStore.reset([{ stop: gangnamStops[0], addedAt: FETCHED_AT, stale: false }]);
    alertsStore.reset([{ alert: alert(), notificationId: null, scheduledFor: null, notified: false, syncedAt: FETCHED_AT }]);
    mockApi({ '/health': health('live'), '/alerts': { device_id: 'x', fetched_at: FETCHED_AT, alerts: [alert()] } });
    await renderWithProviders(<SearchScreen />);
    expect(screen.getByText('즐겨찾는 노선')).toBeTruthy();
    expect(screen.getByTestId(`route-row-${route472.id}`)).toBeTruthy();
    expect(screen.queryByTestId('stop-row-991000013')).toBeNull();
    expect(screen.getByTestId('alerts-section')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('tab-stops'));
    expect(screen.getByText('즐겨찾는 정류장')).toBeTruthy();
    expect(screen.getByTestId('stop-row-991000013')).toBeTruthy();
    expect(screen.queryByTestId(`route-row-${route472.id}`)).toBeNull();
    expect(screen.getByTestId('alerts-section')).toBeTruthy();
    expect(callCount('/stops')).toBe(0);
  });

  it('a favorite stop opens S08 directly; a gone one says so [AC-09-3] [AC-09-8]', async () => {
    searchTabStore.reset('stops');
    favoriteStopsStore.reset([
      { stop: gangnamStops[0], addedAt: FETCHED_AT, stale: false },
      { stop: gangnamStops[1], addedAt: FETCHED_AT, stale: true },
    ]);
    mockApi({ '/health': health('live') });
    await renderWithProviders(<SearchScreen />);
    expect(screen.getByText('더 이상 찾을 수 없는 정류장')).toBeTruthy();
    expect(screen.getByTestId('stop-row-991000037').props.accessibilityLabel).toBe(
      '강남역, 정류장 번호 9 0 0 3 7, 선릉사거리 방면, 더 이상 찾을 수 없는 정류장',
    );
    await fireEvent.press(screen.getByTestId('stop-row-991000013'));
    expect(router.push).toHaveBeenCalledWith('/stops/991000013?ars=90013');
  });

  it('recent stops: delete one (long press / action) and clear all, favorites stay [AC-09-7]', async () => {
    searchTabStore.reset('stops');
    favoriteStopsStore.reset([{ stop: stop90001, addedAt: FETCHED_AT, stale: false }]);
    recentStopsStore.reset([
      { stop: gangnamStops[0], viewedAt: FETCHED_AT },
      { stop: gangnamStops[1], viewedAt: FETCHED_AT },
    ]);
    mockApi({ '/health': health('live') });
    await renderWithProviders(<SearchScreen />);
    expect(screen.getByTestId('recent-stops-section')).toBeTruthy();
    await fireEvent(screen.getByTestId('stop-row-991000013'), 'accessibilityAction', { nativeEvent: { actionName: 'delete' } });
    expect(screen.queryByTestId('stop-row-991000013')).toBeNull();
    expect(screen.getByText('최근 본 정류장에서 지웠어요')).toBeTruthy();
    await fireEvent(screen.getByTestId('stop-row-991000037'), 'longPress');
    expect(screen.queryByTestId('stop-row-991000037')).toBeNull();
    recentStopsStore.reset([{ stop: gangnamStops[0], viewedAt: FETCHED_AT }]);
    await flush();
    await fireEvent.press(screen.getByTestId('recent-stops-clear-all'));
    expect(screen.queryByTestId('recent-stops-section')).toBeNull();
    expect(screen.getByText('최근 본 정류장을 모두 지웠어요')).toBeTruthy();
    expect(screen.getByTestId('stop-row-991000001')).toBeTruthy();
  });
});
