import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, screen } from '@testing-library/react-native';

import i18n from '@/i18n';
import { favoritesStore } from '@/features/favorites/favorites-store';
import { recentStore } from '@/features/favorites/recent-store';
import { alertsStore } from '@/features/alerts/alerts-store';
import { SearchScreen } from '@/features/search/search-screen';
import { STORAGE_KEYS } from '@/lib/storage';
import { callCount, fetchMock, installFetchMock, mockApi } from '@/test-utils/api-mock';
import { router } from '@/test-utils/expo-router-mock';
import { health, route472, route7147 } from '@/test-utils/fixtures';
import { renderWithProviders } from '@/test-utils/render';

jest.mock('expo-router', () => require('@/test-utils/expo-router-mock'));

installFetchMock();

const route470 = { ...route472, id: '990000002', name: '470', start_stop_name: '상암차고지', end_stop_name: '경복궁' };
const routeN47 = { ...route472, id: '990000009', name: 'N47', type: 'night' as const, start_stop_name: '수유역', end_stop_name: '종로3가역', interval_min: 20 };

async function typeQuery(text: string) {
  await fireEvent.changeText(screen.getByLabelText(i18n.t('search.label')), text);
  await act(async () => {
    jest.advanceTimersByTime(300); // debounce
  });
}

beforeEach(async () => {
  jest.useFakeTimers();
  await i18n.changeLanguage('ko');
  await AsyncStorage.clear();
  favoritesStore.reset();
  recentStore.reset();
  alertsStore.reset();
  router.push.mockReset();
});
afterEach(() => {
  jest.useRealTimers();
  fetchMock.mockReset();
});

describe('S01 search', () => {
  it('first run: invites to type, blank input sends no search request [AC-01-3]', async () => {
    mockApi({ '/health': health('live') });
    await renderWithProviders(<SearchScreen />);
    expect(screen.getByText('버스 번호를 입력해 보세요')).toBeTruthy();
    await typeQuery('   ');
    expect(screen.getByText('버스 번호를 입력해 보세요')).toBeTruthy();
    expect(callCount('/routes')).toBe(0);
  });

  it('47 → after 300 ms rows with number, type label and terminals [AC-01-1] [USA-01]', async () => {
    mockApi({ '/health': health('dummy'), '/routes': [route470, route472, routeN47, route7147] });
    await renderWithProviders(<SearchScreen />);
    await fireEvent.changeText(screen.getByLabelText('버스 번호 검색'), '47');
    await act(async () => jest.advanceTimersByTime(299));
    expect(callCount('/routes?q=47')).toBe(0);
    await act(async () => jest.advanceTimersByTime(1));
    expect(await screen.findByText('472')).toBeTruthy();
    expect(screen.getByText('470')).toBeTruthy();
    expect(screen.getByText('N47')).toBeTruthy();
    // the badge is drawn as text; for screen readers the type is part of the row label (03 §3-4)
    expect(screen.getAllByText('간선', { includeHiddenElements: true }).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('심야', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^간선 472번, 개포동차고지에서 신촌역/ })).toBeTruthy();
    expect(screen.getByText('개포동차고지 ↔ 신촌역')).toBeTruthy();
    expect(screen.getAllByText('첫차 04:10 · 막차 23:20 · 배차 10분').length).toBeGreaterThan(0);
    expect(screen.getByText('검색 결과 4개')).toBeTruthy();
    expect(callCount('/routes?q=47')).toBe(1);
  });

  it.each([
    ['ko', '"9999" 노선을 찾지 못했어요'],
    ['en', 'No route matches "9999"'],
    ['ja', '「9999」の路線が見つかりません'],
    ['zh', '未找到“9999”线路'],
  ])('no match message in %s [AC-01-2] [USA-07]', async (lang, text) => {
    await i18n.changeLanguage(lang);
    mockApi({ '/health': health('live'), '/routes': [] });
    await renderWithProviders(<SearchScreen />);
    await typeQuery('9999');
    expect(await screen.findByText(text)).toBeTruthy();
  });

  it('tapping a result opens the route detail [AC-01-4]', async () => {
    mockApi({ '/health': health('live'), '/routes': [route472] });
    await renderWithProviders(<SearchScreen />);
    await typeQuery('472');
    await fireEvent.press(await screen.findByTestId('route-row-990000001'));
    expect(router.push).toHaveBeenCalledWith('/routes/990000001');
  });

  it('disallowed characters: inline error, no request (EX-07) [USA-16]', async () => {
    mockApi({ '/health': health('live') });
    await renderWithProviders(<SearchScreen />);
    await typeQuery('47!');
    expect(screen.getByText('숫자·영문·한글만 입력해 주세요')).toBeTruthy();
    expect(callCount('/routes')).toBe(0);
    expect(screen.getByTestId('search-input').props.maxLength).toBe(20);
  });

  it('shows the server error and retries; QUOTA is not retried automatically [USA-08]', async () => {
    let n = 0;
    mockApi({
      '/health': health('live'),
      '/routes': () => (++n === 1 ? { status: 503, body: { code: 'UPSTREAM_QUOTA', message: '__SERVER_MSG__' } } : [route472]),
    });
    await renderWithProviders(<SearchScreen />);
    await typeQuery('472');
    expect(await screen.findByText('오늘 버스 정보 조회 한도를 넘었어요. 내일 다시 이용해 주세요')).toBeTruthy();
    expect(screen.queryByText(/__SERVER_MSG__/)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: '다시 시도' }));
    expect(await screen.findByText('472')).toBeTruthy();
  });

  it('favorites appear on the first render even when the server never answers [AC-05-2] [USA-03]', async () => {
    await AsyncStorage.setItem(
      STORAGE_KEYS.favorites,
      JSON.stringify({ version: 1, items: [{ route: route472, addedAt: '2026-12-03T00:00:00.000Z', stale: false }] }),
    );
    await favoritesStore.hydrate();
    fetchMock.mockImplementation(() => new Promise(() => undefined));
    await renderWithProviders(<SearchScreen />);
    expect(screen.getByTestId('favorites-section')).toBeTruthy();
    expect(screen.getByText('472')).toBeTruthy();
  });

  it('waking state after 3 s, results when the server answers [AC-07-4] [USA-10]', async () => {
    let answer: (v: unknown) => void = () => undefined;
    mockApi({ '/health': health('live'), '/routes': () => new Promise((resolve) => (answer = resolve)) });
    await renderWithProviders(<SearchScreen />);
    await typeQuery('472');
    await act(async () => jest.advanceTimersByTime(2_900));
    expect(screen.queryByTestId('state-waking')).toBeNull();
    await act(async () => jest.advanceTimersByTime(150));
    expect(screen.getByTestId('state-waking')).toBeTruthy();
    expect(screen.getByText('서버를 깨우는 중이에요(최대 1분)')).toBeTruthy();
    await act(async () => answer([route472]));
    expect(await screen.findByText('472')).toBeTruthy();
  });

  it('gives up after 60 s with an error and retry [AC-07-5]', async () => {
    mockApi({ '/health': health('live'), '/routes': () => new Promise(() => undefined) });
    await renderWithProviders(<SearchScreen />);
    await typeQuery('472');
    await act(async () => jest.advanceTimersByTime(60_100));
    expect(screen.getByTestId('state-error')).toBeTruthy();
    expect(screen.getByRole('button', { name: '다시 시도' })).toBeTruthy();
  });

  it('recent routes can be deleted without swiping (accessibility action) [USA-26]', async () => {
    await AsyncStorage.setItem(
      STORAGE_KEYS.recentRoutes,
      JSON.stringify({ version: 1, items: [{ route: route472, viewedAt: '2026-12-03T00:00:00.000Z' }] }),
    );
    await recentStore.hydrate();
    mockApi({ '/health': health('live') });
    await renderWithProviders(<SearchScreen />);
    const row = screen.getByTestId('route-row-990000001');
    expect(row.props.accessibilityActions).toEqual(expect.arrayContaining([expect.objectContaining({ name: 'delete' })]));
    await fireEvent(row, 'accessibilityAction', { nativeEvent: { actionName: 'delete' } });
    expect(screen.queryByTestId('route-row-990000001')).toBeNull();
  });
});
