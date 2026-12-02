import { act, screen } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';

import i18n from '@/i18n';
import { useReconnectedNotice } from '@/features/app/use-reconnected-notice';
import { resetEnv, setEnv } from '@/test-utils/env';
import { renderWithProviders } from '@/test-utils/render';

function Probe() {
  useReconnectedNotice();
  return null;
}

let announce: jest.SpyInstance;

beforeEach(async () => {
  await i18n.changeLanguage('ko');
  resetEnv();
  announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
});
afterEach(() => {
  announce.mockRestore();
  resetEnv();
});

describe('reconnected snackbar [USA-09] (F-F01)', () => {
  it('nothing on first render while online', async () => {
    await renderWithProviders(<Probe />);
    expect(screen.queryByTestId('snackbar')).toBeNull();
    expect(announce).not.toHaveBeenCalled();
  });

  it('offline → online shows "다시 연결되었어요" once and announces it once', async () => {
    await renderWithProviders(<Probe />);
    await act(async () => setEnv({ online: false }));
    expect(screen.queryByTestId('snackbar')).toBeNull();
    await act(async () => setEnv({ online: true }));
    expect(screen.getByTestId('snackbar')).toHaveTextContent('다시 연결되었어요');
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith('다시 연결되었어요');
    // Staying online (e.g. focus changes) does not repeat it.
    await act(async () => setEnv({ screenActive: false }));
    await act(async () => setEnv({ screenActive: true }));
    expect(announce).toHaveBeenCalledTimes(1);
  });

  it('a screen that is not active (kept under another in the stack) does not show it', async () => {
    await renderWithProviders(<Probe />);
    await act(async () => setEnv({ online: false, screenActive: false }));
    await act(async () => setEnv({ online: true }));
    expect(screen.queryByTestId('snackbar')).toBeNull();
    expect(announce).not.toHaveBeenCalled();
    // Becoming active later does not replay an old reconnection.
    await act(async () => setEnv({ screenActive: true }));
    expect(announce).not.toHaveBeenCalled();
  });

  it('uses the current language', async () => {
    await i18n.changeLanguage('ja');
    await renderWithProviders(<Probe />);
    await act(async () => setEnv({ online: false }));
    await act(async () => setEnv({ online: true }));
    expect(announce).toHaveBeenCalledWith('再接続しました');
  });
});
