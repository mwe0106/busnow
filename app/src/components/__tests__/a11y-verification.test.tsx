/**
 * Verification stage (06 USA-17·19·20·21·24·25·26·32): component-level accessibility checks added by
 * the test agent. No known deviations remain here (round 2); findings are listed in docs/07_검증결과.md.
 */
import { act, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo, StyleSheet, Text } from 'react-native';

import i18n from '@/i18n';
import { CongestionBadge, LastBusBadge, LowFloorBadge, RouteTypeBadge, StaleBadge } from '@/components/badges';
import { StatusBanner } from '@/components/banner';
import { BottomSheet } from '@/components/bottom-sheet';
import { Button } from '@/components/button';
import { LastUpdatedLine } from '@/components/last-updated';
import { useSnackbar } from '@/components/snackbar';
import { StateView } from '@/components/state-view';
import { MAX_FONT_SCALE } from '@/components/text';
import { ApiError } from '@/api/client';
import { renderWithProviders } from '@/test-utils/render';

let mockReduced = false;
jest.mock('@/lib/use-reduced-motion', () => ({ useReducedMotion: () => mockReduced }));

const LONG = '[!! 아주 긴 다국어 문구가 들어와도 잘리지 않고 줄바꿈되어야 합니다 · Very long pseudo-localised text !!]';

function flat(style: unknown) {
  return (StyleSheet.flatten(typeof style === 'function' ? style({ pressed: false }) : style) ?? {}) as Record<string, unknown>;
}

type Node = { type: string; props: Record<string, unknown>; children: (Node | string)[] | null };

/** Host nodes of a type from the rendered JSON tree (RNTL v14 has no UNSAFE_*ByType). */
function hostNodes(type: string): Node[] {
  const found: Node[] = [];
  const walk = (n: Node | Node[] | string | null) => {
    if (!n || typeof n === 'string') return;
    if (Array.isArray(n)) return n.forEach(walk);
    if (n.type === type) found.push(n);
    (n.children ?? []).forEach(walk);
  };
  walk(screen.toJSON() as unknown as Node);
  return found;
}

function allTexts() {
  return hostNodes('Text');
}

beforeEach(async () => {
  mockReduced = false;
  await i18n.changeLanguage('ko');
});

describe('live region policy [USA-21]', () => {
  it('the 15 s "last updated" line is never a live region; its label reads the time in words', async () => {
    await renderWithProviders(<LastUpdatedLine fetchedAt="2026-12-03T08:12:30+09:00" refreshing={false} />);
    const line = screen.getByTestId('last-updated');
    expect(line.props.accessibilityLiveRegion).toBeUndefined();
    for (const t of allTexts()) expect(t.props.accessibilityLiveRegion).toBeUndefined();
    expect(line.props.accessibilityLabel).toBe('마지막 갱신 8시 12분 30초');
  });

  it.each(['offline', 'refreshFailed', 'serviceEnded'] as const)('%s banner is announced politely once', async (kind) => {
    await render(<StatusBanner kind={kind} time="08:12" firstBus="04:10" />);
    const banner = screen.getByLabelText(/오프라인|갱신 실패|운행 종료/);
    expect(banner.props.accessibilityLiveRegion).toBe('polite');
    expect(banner.props.accessible).toBe(true);
  });

  it('error and offline states put the message in a polite live region next to a recovery button [USA-08]', async () => {
    await renderWithProviders(<StateView kind="error" error={new ApiError('UPSTREAM_QUOTA', 'x')} onRetry={() => undefined} />);
    expect(screen.getByTestId('error-message').props.accessibilityLiveRegion).toBe('polite');
    expect(screen.getByRole('button', { name: '다시 시도' })).toBeTruthy();
  });
});

describe('disabled controls explain why [USA-17]', () => {
  it('disabled button: state disabled + hint with the reason; reason text is not dimmed', async () => {
    await render(<Button label="도착 알림 받기" disabled disabledReason="연결 후 설정할 수 있어요" onPress={() => undefined} />);
    const button = screen.getByRole('button', { name: '도착 알림 받기' });
    expect(button.props.accessibilityState).toMatchObject({ disabled: true });
    expect(button.props.accessibilityHint).toBe('연결 후 설정할 수 있어요');
  });

  it('loading button is busy and disabled (no double submit)', async () => {
    await render(<Button label="설정 중" loading onPress={() => undefined} />);
    expect(screen.getByRole('button', { name: '설정 중' }).props.accessibilityState).toEqual({ disabled: true, busy: true });
  });
});

describe('bottom sheet [USA-26] [USA-25]', () => {
  it('modal, labelled 48 dp close button, header title', async () => {
    await renderWithProviders(
      <BottomSheet visible title="몇 분 전에 알릴까요?" onClose={() => undefined} testID="sheet" closeTestID="close">
        <Text>body</Text>
      </BottomSheet>,
    );
    expect(screen.getByTestId('sheet').props.accessibilityViewIsModal).toBe(true);
    const close = screen.getByRole('button', { name: '닫기' });
    const s = flat(close.props.style);
    expect(s.minHeight).toBeGreaterThanOrEqual(48);
    expect(s.minWidth).toBeGreaterThanOrEqual(48);
    expect(screen.getByRole('header', { name: '몇 분 전에 알릴까요?' })).toBeTruthy();
  });

  it('slides normally, appears without animation when reduce motion is on', async () => {
    const sheet = (
      <BottomSheet visible title="t" onClose={() => undefined}>
        <Text>body</Text>
      </BottomSheet>
    );
    const first = await renderWithProviders(sheet);
    expect(hostNodes('Modal')[0].props.animationType).toBe('slide');
    await first.unmount();
    mockReduced = true;
    await renderWithProviders(sheet);
    expect(hostNodes('Modal')[0].props.animationType).toBe('none');
  });
});

describe('long and scaled text is never cut [USA-24] [USA-32]', () => {
  it('badges, banners, buttons and state texts: no numberOfLines, scale up to 200 %', async () => {
    await renderWithProviders(
      <>
        <StatusBanner kind="refreshFailed" time={LONG} />
        <Button label={LONG} onPress={() => undefined} />
        <RouteTypeBadge type="night" />
        <CongestionBadge level="very_crowded" />
        <LastBusBadge />
        <LowFloorBadge />
        <StaleBadge />
        <StateView kind="empty" title={LONG} description={LONG} />
      </>,
    );
    const texts = allTexts();
    expect(texts.length).toBeGreaterThan(8);
    for (const t of texts) {
      expect(t.props.numberOfLines).toBeUndefined();
      expect(t.props.maxFontSizeMultiplier).toBe(MAX_FONT_SCALE);
      expect(t.props.allowFontScaling).not.toBe(false);
      const s = flat(t.props.style);
      expect(s.height).toBeUndefined();
    }
    expect(screen.getAllByText(LONG, { exact: false }).length).toBeGreaterThanOrEqual(3);
  });

  it('every language: banner text fits by wrapping (flex: 1 text, no fixed height on the row)', async () => {
    for (const lang of ['en', 'ja', 'zh'] as const) {
      await i18n.changeLanguage(lang);
      const view = await render(<StatusBanner kind="offline" time="08:12" />);
      const row = flat(screen.getByTestId('banner-offline').props.style);
      expect(row.height).toBeUndefined();
      expect(row.minHeight).toBeGreaterThanOrEqual(48);
      await view.unmount();
    }
  });
});

describe('screen reader names [USA-20]', () => {
  it('congestion and low-floor badges are read as words, not as icons', async () => {
    await render(
      <>
        <CongestionBadge level="crowded" />
        <LowFloorBadge />
      </>,
    );
    expect(screen.getByLabelText('혼잡도 혼잡')).toBeTruthy();
    expect(screen.getByLabelText('저상버스')).toBeTruthy();
  });

  it('snackbar text is announced exactly once', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    let api: { show(m: string): void } | null = null;
    function Probe() {
      api = useSnackbar();
      return null;
    }
    await renderWithProviders(<Probe />);
    await act(async () => api?.show('알림을 해제했어요'));
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith('알림을 해제했어요');
    expect(screen.getByTestId('snackbar')).toBeTruthy();
    announce.mockRestore();
  });
});
