import '@/i18n';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { changeLanguage } from 'i18next';

import SearchScreen from '@/app/index';

jest.mock('expo-router', () => ({
  Link: ({ children }: { children: React.ReactNode }) => children,
}));

const fetchMock = jest.fn();
globalThis.fetch = fetchMock as unknown as typeof fetch;

const route472 = {
  id: '100100075',
  name: '472',
  type: 'trunk',
  start_stop_name: '개포동차고지',
  end_stop_name: '신촌로타리',
  first_bus_time: '04:10',
  last_bus_time: '23:20',
  interval_min: 9,
};

async function renderScreen() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return await render(
    <QueryClientProvider client={client}>
      <SearchScreen />
    </QueryClientProvider>,
  );
}

async function typeQuery(text: string) {
  await fireEvent.changeText(screen.getByLabelText('버스 번호 (예: 472)'), text);
  await act(async () => {
    jest.advanceTimersByTime(300); // debounce
  });
}

beforeAll(() => changeLanguage('ko'));
beforeEach(() => jest.useFakeTimers());
afterEach(() => {
  jest.useRealTimers();
  fetchMock.mockReset();
});

it('shows a hint before typing', async () => {
  await renderScreen();
  expect(screen.getByText('버스 번호를 입력하세요')).toBeTruthy();
  expect(fetchMock).not.toHaveBeenCalled();
});

it('lists matching routes', async () => {
  fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => [route472] });
  await renderScreen();
  await typeQuery('472');
  expect(await screen.findByText('472')).toBeTruthy();
  expect(screen.getByText('개포동차고지 ↔ 신촌로타리')).toBeTruthy();
  expect(screen.getByText('첫차 04:10 · 막차 23:20 · 배차 9분')).toBeTruthy();
});

it('says so when nothing matches', async () => {
  fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => [] });
  await renderScreen();
  await typeQuery('9999');
  expect(await screen.findByText('"9999" 노선을 찾지 못했어요')).toBeTruthy();
});

it('shows the server error and retries', async () => {
  fetchMock.mockResolvedValueOnce({
    ok: false,
    status: 503,
    json: async () => ({ code: 'UPSTREAM_QUOTA', message: 'quota' }),
  });
  await renderScreen();
  await typeQuery('472');
  expect(await screen.findByText('오늘 버스 정보 조회 한도를 넘었어요')).toBeTruthy();

  fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => [route472] });
  await fireEvent.press(screen.getByText('다시 시도'));
  expect(await screen.findByText('472')).toBeTruthy();
});
