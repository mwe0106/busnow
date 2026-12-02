import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import '@/i18n';
import { Button } from '@/components/button';
import { HeaderIconButton } from '@/components/header-icon-button';
import { RouteRow } from '@/components/route-row';
import { SegmentedTabs } from '@/components/segmented';
import { MAX_FONT_SCALE } from '@/components/text';
import { route472 } from '@/test-utils/fixtures';

function flat(style: unknown) {
  return StyleSheet.flatten(typeof style === 'function' ? style({ pressed: false }) : style) ?? {};
}

describe('touch targets ≥ 48 dp and text scaling [USA-19] [USA-24]', () => {
  it('buttons, icon buttons, tabs and rows', async () => {
    await render(
      <>
        <Button label="다시 시도" onPress={() => undefined} />
        <HeaderIconButton icon="settings" label="설정" onPress={() => undefined} />
        <SegmentedTabs
          value="list"
          onChange={() => undefined}
          options={[
            { value: 'list', label: '목록', a11yLabel: '목록 보기', testID: 'segment-list' },
            { value: 'map', label: '노선도', a11yLabel: '노선도 보기', testID: 'segment-map' },
          ]}
        />
        <RouteRow route={route472} onPress={() => undefined} />
      </>,
    );
    for (const el of [...screen.getAllByRole('button'), ...screen.getAllByRole('tab')]) {
      const s = flat(el.props.style) as { minHeight?: number; height?: number };
      const slop = typeof el.props.hitSlop === 'number' ? el.props.hitSlop * 2 : 0;
      expect((s.minHeight ?? s.height ?? 0) + slop).toBeGreaterThanOrEqual(48);
    }
    const icon = flat(screen.getByRole('button', { name: '설정' }).props.style) as { minWidth?: number };
    expect(icon.minWidth).toBeGreaterThanOrEqual(48);
  });

  it('labels do not include role words and the button label equals its visible text', async () => {
    await render(<Button label="다시 시도" onPress={() => undefined} />);
    const button = screen.getByRole('button', { name: '다시 시도' });
    expect(button.props.accessibilityLabel).not.toMatch(/버튼|button/i);
    expect(screen.getByText('다시 시도')).toBeTruthy();
  });

  it('text scales up to 200 %', async () => {
    expect(MAX_FONT_SCALE).toBe(2);
    await render(<Button label="다시 시도" onPress={() => undefined} />);
    expect(screen.getByText('다시 시도').props.maxFontSizeMultiplier).toBe(2);
    expect(screen.getByText('다시 시도').props.numberOfLines).toBeUndefined();
  });
});
