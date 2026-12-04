import { act, screen } from '@testing-library/react-native';

import i18n from '@/i18n';
import { DemoBadge } from '@/components/demo-badge';
import { fetchMock, installFetchMock, mockApi } from '@/test-utils/api-mock';
import { health } from '@/test-utils/fixtures';
import { renderWithProviders } from '@/test-utils/render';

installFetchMock();

beforeEach(() => i18n.changeLanguage('ko'));
afterEach(() => fetchMock.mockReset());

describe('demo data badge [AC-NF-5] [USA-13]', () => {
  it.each([
    ['dummy', true],
    ['replay', true],
    ['live', false],
    ['record', false],
  ])('mode %s → badge %p', async (mode, shown) => {
    mockApi({ '/health': health(mode) });
    await renderWithProviders(<DemoBadge />);
    await act(async () => new Promise((r) => setTimeout(r, 10)));
    if (shown) {
      expect(screen.getByLabelText('데모 데이터, 실제 버스 위치가 아닙니다')).toBeTruthy();
      expect(screen.getByText('데모 데이터')).toBeTruthy();
    } else {
      expect(screen.queryByTestId('demo-badge')).toBeNull();
    }
  });

  it('no badge when /health fails', async () => {
    mockApi({ '/health': { status: 500, body: { code: 'INTERNAL', message: 'x' } } });
    await renderWithProviders(<DemoBadge />);
    await act(async () => new Promise((r) => setTimeout(r, 10)));
    expect(screen.queryByTestId('demo-badge')).toBeNull();
  });
});
