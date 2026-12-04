/** 07 F-F07 / 03 §6-5: visible separators come from `common.separator` (ja `・`), not a hard-coded " · ". */
import { render, screen } from '@testing-library/react-native';

import i18n from '@/i18n';
import { routeMeta } from '@/components/route-row';
import { StateView } from '@/components/state-view';
import { AlertCard } from '@/features/alerts/alert-card';
import { alert, route472 } from '@/test-utils/fixtures';

afterEach(async () => {
  await i18n.changeLanguage('ko');
});

describe('language separator [USA-29]', () => {
  it.each([
    ['ko', ' · '],
    ['ja', '・'],
  ])('route row meta joins with the %s separator', async (lang, sep) => {
    await i18n.changeLanguage(lang);
    const meta = routeMeta(i18n.t, route472);
    expect(meta).toContain(`${sep}${i18n.t('search.interval', { min: route472.interval_min })}`);
    if (lang === 'ja') expect(meta).not.toContain(' · ');
  });

  it('alert card uses the ja separator', async () => {
    await i18n.changeLanguage('ja');
    await render(<AlertCard item={{ alert: alert(), notificationId: null, scheduledFor: null, notified: false, syncedAt: '' }} onPress={() => undefined} onCancel={() => undefined} />);
    expect(screen.getByText(/^472・/)).toBeTruthy();
    expect(screen.getByText(/^3分前に通知・/)).toBeTruthy();
    expect(screen.queryByText(/ · /)).toBeNull();
  });
});

describe('empty state live region [USA-07] (F-F02)', () => {
  function liveRegionAbove(text: string): unknown {
    let node: ReturnType<typeof screen.getByText> | null = screen.getByText(text);
    while (node) {
      if (node.props.accessibilityLiveRegion !== undefined) return node.props.accessibilityLiveRegion;
      node = node.parent as typeof node;
    }
    return undefined;
  }

  it('announce → the title group is a polite live region', async () => {
    await render(<StateView kind="empty" title="결과 없음" announce />);
    expect(liveRegionAbove('결과 없음')).toBe('polite');
  });

  it('without announce → no live region (e.g. "no map" state)', async () => {
    await render(<StateView kind="empty" title="노선도 없음" />);
    expect(liveRegionAbove('노선도 없음')).toBeUndefined();
  });
});
