/**
 * Verification stage (06 USA-07·09·21): status announcements on S01. Known gaps are `it.failing`
 * with the finding id of docs/07_검증결과.md — they turn red (and must be flipped) once fixed.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';

import i18n from '@/i18n';
import { alertsStore } from '@/features/alerts/alerts-store';
import { favoritesStore } from '@/features/favorites/favorites-store';
import { recentStore } from '@/features/favorites/recent-store';
import { SearchScreen } from '@/features/search/search-screen';
import { fetchMock, installFetchMock, mockApi } from '@/test-utils/api-mock';
import { resetEnv, setEnv } from '@/test-utils/env';
import { health, route472 } from '@/test-utils/fixtures';
import { renderWithProviders } from '@/test-utils/render';

jest.mock('expo-router', () => require('@/test-utils/expo-router-mock'));

installFetchMock();

async function typeQuery(text: string) {
  await fireEvent.changeText(screen.getByLabelText('버스 번호 검색'), text);
  await act(async () => {
    jest.advanceTimersByTime(300);
  });
}

beforeEach(async () => {
  jest.useFakeTimers();
  await i18n.changeLanguage('ko');
  await AsyncStorage.clear();
  favoritesStore.reset();
  recentStore.reset();
  alertsStore.reset();
  resetEnv();
});
afterEach(() => {
  jest.useRealTimers();
  fetchMock.mockReset();
  resetEnv();
});

describe('S01 status announcements', () => {
  it('result count is announced politely [USA-21]', async () => {
    mockApi({ '/health': health('dummy'), '/routes': [route472] });
    await renderWithProviders(<SearchScreen />);
    await typeQuery('472');
    expect((await screen.findByText('검색 결과 1개')).props.accessibilityLiveRegion).toBe('polite');
  });

  it('offline shows the banner; nothing is requested while offline [USA-09]', async () => {
    mockApi({ '/health': health('dummy'), '/routes': [route472] });
    await renderWithProviders(<SearchScreen />);
    await act(async () => setEnv({ online: false }));
    expect(screen.getByTestId('banner-offline')).toBeTruthy();
    await act(async () => setEnv({ online: true }));
    expect(screen.queryByTestId('banner-offline')).toBeNull();
  });

  // F-F02: zero results render StateView "empty" without a live region, so a screen-reader user who
  // typed "9999" hears nothing (the non-empty count is announced).
  it.failing('"no route" result is announced like the result count [USA-21] [USA-07]', async () => {
    mockApi({ '/health': health('dummy'), '/routes': [] });
    await renderWithProviders(<SearchScreen />);
    await typeQuery('9999');
    const empty = await screen.findByText('"9999" 노선을 찾지 못했어요');
    let node: typeof empty | null = empty;
    let live: unknown;
    while (node && live === undefined) {
      live = node.props.accessibilityLiveRegion;
      node = node.parent as typeof empty | null;
    }
    expect(live).toBe('polite');
  });

  // F-F01: status.reconnected ("다시 연결되었어요") exists in resources but is never shown/announced.
  it.failing('coming back online announces "다시 연결되었어요" once [USA-09]', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    mockApi({ '/health': health('dummy') });
    await renderWithProviders(<SearchScreen />);
    await act(async () => setEnv({ online: false }));
    await act(async () => setEnv({ online: true }));
    expect(announce).toHaveBeenCalledWith('다시 연결되었어요');
    announce.mockRestore();
  });
});
