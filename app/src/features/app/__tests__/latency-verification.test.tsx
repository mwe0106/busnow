/**
 * Verification stage, latency P1 (06 SEC-33, SEC-34, USA-42): warm-up request shape, instant-header
 * snapshots shown as plain text, placeholder bars hidden from screen readers. Added by the test agent.
 */
import { render, screen } from '@testing-library/react-native';

import i18n from '@/i18n';
import { warmUpServer } from '@/features/app/use-server-warmup';
import { RouteInfoHeader } from '@/features/route-detail/route-info-header';
import { routeSnapshotOf } from '@/features/snapshots/route-snapshot';
import { fetchMock, installFetchMock, mockApi } from '@/test-utils/api-mock';
import { health, route472 } from '@/test-utils/fixtures';
import { testQueryClient } from '@/test-utils/render';

installFetchMock();

beforeEach(async () => {
  await i18n.changeLanguage('ko');
});
afterEach(() => fetchMock.mockReset());

describe('FL-03 warm-up request [SEC-33]', () => {
  it('is a bare GET /health: no query, no device id, no Accept-Encoding set by the app', async () => {
    mockApi({ '/health': health('dummy') });
    const client = testQueryClient();
    expect(warmUpServer(client, true)).toBe(true);
    await new Promise((r) => setTimeout(r, 0));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const u = new URL(url);
    expect(u.pathname).toBe('/health');
    expect(u.search).toBe('');
    expect((init.method ?? 'GET').toUpperCase()).toBe('GET');
    expect(init.body).toBeUndefined();
    const headers = Object.keys((init.headers ?? {}) as Record<string, string>).map((h) => h.toLowerCase());
    expect(headers).not.toContain('accept-encoding');
    expect(JSON.stringify(init)).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-4/);
  });

  it('called repeatedly in a burst it sends one request (dedupe while in flight)', async () => {
    let release: (v: unknown) => void = () => undefined;
    mockApi({ '/health': () => new Promise((r) => (release = r)) });
    const client = testQueryClient();
    for (let i = 0; i < 20; i += 1) warmUpServer(client, true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    release(health('dummy'));
    await new Promise((r) => setTimeout(r, 0));
  });

  it('offline: nothing is sent', () => {
    const client = testQueryClient();
    expect(warmUpServer(client, false)).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('FL-02 instant header [SEC-34] [USA-42]', () => {
  it('snapshot text from storage or caches is shown as text, never interpreted', async () => {
    const snap = routeSnapshotOf({ ...route472, name: '{{count}}', start_stop_name: '<b>$t(common.close)</b>', end_stop_name: '{{name}}' });
    await render(<RouteInfoHeader route={snap} />);
    expect(screen.getByText('{{count}}')).toBeTruthy();
    expect(screen.getByText('<b>$t(common.close)</b> ↔ {{name}}')).toBeTruthy();
    expect(screen.queryByText(/닫기/)).toBeNull();
  });

  it('a partial snapshot keeps placeholder bars that screen readers skip; the number is a header', async () => {
    await render(<RouteInfoHeader route={{ id: '990000001', name: '472', type: null, summary: null }} />);
    expect(screen.getByRole('header', { name: '472' })).toBeTruthy();
    const pending = screen.getByTestId('route-header-pending', { includeHiddenElements: true });
    expect(pending.props.importantForAccessibility).toBe('no-hide-descendants');
    expect(pending.props.accessibilityElementsHidden).toBe(true);
  });
});
