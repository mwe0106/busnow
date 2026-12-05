/**
 * Verification stage, stop lookup round (06 USA-35~41, SEC-29): S08 and S01-tab accessibility and
 * external-text checks added by the test agent. Known deviations would be `it.failing` with the 07
 * finding id; none at the time of writing.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import i18n from '@/i18n';
import type { StopBoard } from '@/api/types';
import { alertsStore } from '@/features/alerts/alerts-store';
import { favoriteStopsStore } from '@/features/favorites/favorite-stops-store';
import { recentStopsStore } from '@/features/favorites/recent-stops-store';
import { SearchScreen } from '@/features/search/search-screen';
import { searchTabStore } from '@/features/search/search-tab-store';
import { StopBoardScreen } from '@/features/stop-board/stop-board-screen';
import { clock } from '@/lib/clock';
import { fetchMock, installFetchMock, mockApi } from '@/test-utils/api-mock';
import { resetEnv } from '@/test-utils/env';
import { health } from '@/test-utils/fixtures';
import { renderWithProviders } from '@/test-utils/render';
import { board90001, board90247Night, boardRow, route6001, stop90001 } from '@/test-utils/stop-fixtures';

jest.mock('expo-router', () => require('@/test-utils/expo-router-mock'));

installFetchMock();

type Node = { type: string; props: Record<string, unknown>; children: (Node | string)[] | null };

function hostNodes(type: string, root: Node | Node[] | string | null = screen.toJSON() as unknown as Node): Node[] {
  const found: Node[] = [];
  const walk = (n: Node | Node[] | string | null) => {
    if (!n || typeof n === 'string') return;
    if (Array.isArray(n)) return n.forEach(walk);
    if (n.type === type) found.push(n);
    (n.children ?? []).forEach(walk);
  };
  walk(root);
  return found;
}

function findByTestId(testID: string, root: Node | Node[] | string | null = screen.toJSON() as unknown as Node): Node | null {
  let hit: Node | null = null;
  const walk = (n: Node | Node[] | string | null) => {
    if (hit || !n || typeof n === 'string') return;
    if (Array.isArray(n)) return n.forEach(walk);
    if (n.props.testID === testID) hit = n;
    (n.children ?? []).forEach(walk);
  };
  walk(root);
  return hit;
}

const flat = (style: unknown) =>
  (StyleSheet.flatten(typeof style === 'function' ? style({ pressed: false }) : style) ?? {}) as Record<string, unknown>;

async function flush() {
  for (let i = 0; i < 6; i += 1) {
    await act(async () => {
      jest.advanceTimersByTime(0);
    });
  }
}

async function renderBoard(board: StopBoard) {
  mockApi({ '/health': health('dummy'), [`/stops/${board.stop.id}/arrivals`]: board });
  await renderWithProviders(<StopBoardScreen params={{ stopId: board.stop.id, ars: board.stop.ars_id ?? undefined }} />);
  await flush();
}

beforeEach(async () => {
  jest.useFakeTimers();
  jest.spyOn(clock, 'now').mockReturnValue(Date.parse('2026-12-03T08:10:00+09:00'));
  resetEnv();
  await i18n.changeLanguage('ko');
  await AsyncStorage.clear();
  alertsStore.reset();
  favoriteStopsStore.reset();
  recentStopsStore.reset();
  searchTabStore.reset();
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  fetchMock.mockReset();
});

describe('S08 row: two separate touch targets [USA-37]', () => {
  it('move area ≥72 high and the 48×48 bell are siblings (the bell is not inside the move area)', async () => {
    await renderBoard(board90001());
    const move = findByTestId('board-row-990000002-42');
    const bell = findByTestId('board-alert-990000002-42');
    expect(move).not.toBeNull();
    expect(bell).not.toBeNull();
    expect(findByTestId('board-alert-990000002-42', move)).toBeNull();
    expect(flat(move!.props.style).minHeight).toBeGreaterThanOrEqual(72);
    const b = flat(bell!.props.style);
    expect(b.width).toBeGreaterThanOrEqual(48);
    expect(b.minHeight ?? b.height).toBeGreaterThanOrEqual(48);
    expect(move!.props.accessibilityRole).toBe('button');
    expect(bell!.props.accessibilityRole).toBe('button');
    expect(bell!.props.accessibilityLabel).toBe('470번 도착 알림 받기');
  });

  it('a disabled bell stays focusable, says why, and ignores presses [USA-17] [AC-08-12]', async () => {
    await renderBoard({
      ...board90001(),
      rows: [boardRow(route6001, 9, { service_status: 'ended', first: null, second: null })],
    });
    const bell = screen.getByTestId('board-alert-990000008-9');
    expect(bell.props.accessibilityState).toMatchObject({ disabled: true });
    expect(typeof bell.props.accessibilityHint).toBe('string');
    expect((bell.props.accessibilityHint as string).length).toBeGreaterThan(3);
    await fireEvent.press(bell);
    await flush();
    expect(screen.queryByTestId('alert-sheet')).toBeNull();
  });
});

describe('S08 text scaling and live regions [USA-38] [USA-39]', () => {
  it('row and header texts scale to 200 %; only names/directions may use 2-line ellipsis', async () => {
    await renderBoard(board90247Night());
    const texts = hostNodes('Text');
    expect(texts.length).toBeGreaterThan(10);
    for (const t of texts) {
      expect(t.props.maxFontSizeMultiplier).toBe(2);
      expect(t.props.allowFontScaling).not.toBe(false);
      expect(flat(t.props.style).height).toBeUndefined();
      if (t.props.numberOfLines !== undefined) expect(t.props.numberOfLines).toBe(2);
    }
  });

  it('no row, time or status line is a live region; only banners/empty states may be', async () => {
    await renderBoard(board90247Night());
    const live = [...hostNodes('View'), ...hostNodes('Text')].filter((n) => n.props.accessibilityLiveRegion);
    for (const n of live) {
      expect(String(n.props.testID ?? '')).toMatch(/^(banner-|board-empty|state-|error-message|search-)|^$/);
      expect(String(n.props.testID ?? '')).not.toMatch(/^board-row|^last-updated/);
    }
  });
});

describe('external text from the server is shown as text [SEC-29] [SEC-24]', () => {
  it('stop and route names that look like placeholders or markup are not interpreted; server message hidden', async () => {
    const board = board90001();
    board.stop = { ...stop90001, name: '{{count}}<b>정류장</b>', direction: '$t(common.close)' };
    board.rows = [
      {
        ...board.rows[1],
        direction: '{{name}}',
        first: board.rows[1].first ? { ...board.rows[1].first, message: '__SERVER_MSG__' } : null,
      },
    ];
    await renderBoard(board);
    expect(screen.getByText('{{count}}<b>정류장</b>')).toBeTruthy();
    expect(screen.getAllByText(/\$t\(common\.close\)/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/\{\{name\}\}/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/__SERVER_MSG__/)).toBeNull();
    expect(screen.queryByText('닫기 방면')).toBeNull();
  });
});

describe('S01 routes | stops tabs [USA-35]', () => {
  it('tablist with two 48 dp tabs, names include the visible words, selected state follows the tab', async () => {
    mockApi({ '/health': health('dummy') });
    await renderWithProviders(<SearchScreen />);
    await flush();
    const routes = screen.getByTestId('tab-routes');
    const stops = screen.getByTestId('tab-stops');
    for (const tab of [routes, stops]) {
      expect(tab.props.accessibilityRole).toBe('tab');
      expect(flat(tab.props.style).minHeight).toBeGreaterThanOrEqual(48);
    }
    expect(routes.props.accessibilityLabel).toContain('노선');
    expect(stops.props.accessibilityLabel).toContain('정류장');
    expect(routes.props.accessibilityState?.selected).toBe(true);
    await fireEvent.press(stops);
    await flush();
    expect(screen.getByTestId('tab-stops').props.accessibilityState?.selected).toBe(true);
    expect(screen.getByTestId('tab-routes').props.accessibilityState?.selected).toBe(false);
  });

  it('stop-tab input help/error lines are polite live regions; cross hint button is 48 dp [USA-36]', async () => {
    mockApi({ '/health': health('dummy') });
    await renderWithProviders(<SearchScreen />);
    await flush();
    await fireEvent.press(screen.getByTestId('tab-stops'));
    await fireEvent.changeText(screen.getByTestId('search-input'), '472');
    await act(async () => {
      jest.advanceTimersByTime(300);
    });
    await flush();
    expect(screen.getByTestId('search-help').props.accessibilityLiveRegion).toBe('polite');
    const cross = screen.getByTestId('cross-to-routes');
    expect(flat(cross.props.style).minHeight).toBeGreaterThanOrEqual(48);
    expect(cross.props.accessibilityLabel).toContain('472');
    await fireEvent.changeText(screen.getByTestId('search-input'), '강남역;');
    await flush();
    expect(screen.getByTestId('search-error').props.accessibilityLiveRegion).toBe('polite');
  });
});
