import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, screen } from '@testing-library/react-native';

import i18n from '@/i18n';
import { languageStore } from '@/i18n/language-store';
import { LanguageScreen } from '@/features/settings/language-screen';
import { RouteDetailScreen } from '@/features/route-detail/route-detail-screen';
import { STORAGE_KEYS } from '@/lib/storage';
import { fetchMock, installFetchMock, mockApi } from '@/test-utils/api-mock';
import { resetEnv } from '@/test-utils/env';
import { buses472, detail472, health } from '@/test-utils/fixtures';
import { renderWithProviders } from '@/test-utils/render';

jest.mock('expo-router', () => require('@/test-utils/expo-router-mock'));

installFetchMock();

async function flush() {
  for (let i = 0; i < 6; i += 1) {
    await act(async () => {
      jest.advanceTimersByTime(0);
    });
  }
}

beforeEach(async () => {
  jest.useFakeTimers();
  resetEnv();
  await AsyncStorage.clear();
  languageStore.reset();
  await i18n.changeLanguage('ko');
});
afterEach(() => {
  jest.useRealTimers();
  fetchMock.mockReset();
});

it('choosing 日本語 switches visible screens immediately, stop names stay Korean, choice is saved [AC-06-3] [USA-04]', async () => {
  mockApi({ '/health': health('live'), '/routes/990000001': detail472, '/routes/990000001/buses': buses472() });
  await renderWithProviders(
    <>
      <RouteDetailScreen params={{ routeId: '990000001' }} />
      <LanguageScreen />
    </>,
  );
  await flush();
  expect(screen.getByText('마지막 갱신 08:10:00')).toBeTruthy();
  const ja = screen.getByRole('radio', { name: '日本語' });
  expect(ja.props.accessibilityLanguage).toBe('ja');
  await fireEvent.press(ja);
  await flush();
  expect(screen.getByText('最終更新 08:10:00')).toBeTruthy();
  expect(screen.getByText('リスト')).toBeTruthy();
  expect(screen.getAllByText('개포동차고지').length).toBeGreaterThan(0);
  expect(screen.getByRole('radio', { name: '日本語' }).props.accessibilityState).toMatchObject({ selected: true });
  expect(JSON.parse((await AsyncStorage.getItem(STORAGE_KEYS.language)) as string)).toEqual({ version: 1, value: 'ja' });
});

it('each language is written in its own language', async () => {
  await renderWithProviders(<LanguageScreen />);
  for (const name of ['한국어', 'English', '日本語', '中文(简体)']) {
    expect(screen.getByRole('radio', { name })).toBeTruthy();
  }
  expect(screen.getByRole('radio', { name: '시스템 설정 따름' }).props.accessibilityState).toMatchObject({ selected: true });
});
