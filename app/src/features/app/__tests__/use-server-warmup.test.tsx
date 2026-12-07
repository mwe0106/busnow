import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import '@/i18n';
import { DemoBadge } from '@/components/demo-badge';
import { WARMUP_AFTER_BACKGROUND_MS, WARMUP_RECENT_MS } from '@/constants/config';
import { useServerWarmup, warmUpServer } from '@/features/app/use-server-warmup';
import { callCount, fetchMock, installFetchMock, mockApi } from '@/test-utils/api-mock';
import { resetEnv, setEnv } from '@/test-utils/env';
import { health } from '@/test-utils/fixtures';
import { testQueryClient } from '@/test-utils/render';

jest.mock('@/lib/use-app-active', () => ({
  useAppActive: () => require('@/test-utils/env').useEnv('appActive'),
}));

installFetchMock();

const HEALTH = 'GET /health';

function Root({ children }: { children?: ReactNode }) {
  useServerWarmup();
  return <>{children}</>;
}

async function flush() {
  for (let i = 0; i < 5; i += 1) {
    await act(async () => {
      jest.advanceTimersByTime(0);
    });
  }
}

async function advance(ms: number) {
  await act(async () => {
    jest.advanceTimersByTime(ms);
  });
  await flush();
}

async function mount(children?: ReactNode, client = testQueryClient()) {
  const result = await render(
    <QueryClientProvider client={client}>
      <Root>{children}</Root>
    </QueryClientProvider>,
  );
  await flush();
  return { ...result, client };
}

async function background(ms: number) {
  await act(async () => setEnv({ appActive: false }));
  await advance(ms);
  await act(async () => setEnv({ appActive: true }));
  await flush();
}

beforeEach(() => {
  jest.useFakeTimers();
  resetEnv();
  mockApi({ '/health': health('dummy') });
});
afterEach(() => {
  jest.useRealTimers();
  fetchMock.mockReset();
});

describe('FL-03 server warm-up (05 §17-2)', () => {
  it('FL-03: sends GET /health once at app start, without any screen mounted', async () => {
    await mount();
    expect(callCount(HEALTH)).toBe(1);
    await advance(60_000);
    expect(callCount(HEALTH)).toBe(1);
  });

  it('FL-03: shares the demo badge /health query — one request, and the badge uses its result', async () => {
    await mount(<DemoBadge />);
    expect(callCount(HEALTH)).toBe(1);
    expect(screen.getByTestId('demo-badge')).toBeTruthy();
  });

  it('FL-03: the badge mounting while the warm-up is still in flight does not send a second request', async () => {
    let resolve: (v: unknown) => void = () => undefined;
    mockApi({ '/health': () => new Promise((r) => (resolve = r)) });
    const { client, rerender } = await mount();
    expect(callCount(HEALTH)).toBe(1);
    await rerender(
      <QueryClientProvider client={client}>
        <Root>
          <DemoBadge />
        </Root>
      </QueryClientProvider>,
    );
    await flush();
    expect(callCount(HEALTH)).toBe(1);
    await act(async () => resolve(health('replay')));
    await flush();
    expect(screen.getByTestId('demo-badge')).toBeTruthy();
  });

  it('FL-03: back to the foreground after ≥ 10 min in the background → one more /health', async () => {
    await mount();
    await background(WARMUP_AFTER_BACKGROUND_MS);
    expect(callCount(HEALTH)).toBe(2);
    await advance(60_000);
    expect(callCount(HEALTH)).toBe(2);
  });

  it('FL-03: a background shorter than 10 min sends nothing on return', async () => {
    await mount();
    await background(WARMUP_AFTER_BACKGROUND_MS - 1_000);
    expect(callCount(HEALTH)).toBe(1);
  });

  it('FL-03: offline at start or on return → skipped (no request, nothing shown)', async () => {
    setEnv({ online: false });
    await mount();
    expect(callCount(HEALTH)).toBe(0);
    await background(WARMUP_AFTER_BACKGROUND_MS);
    expect(callCount(HEALTH)).toBe(0);
  });

  it('FL-03: a failure (server down / timeout) is swallowed: no throw, no UI, no retry', async () => {
    mockApi({ '/health': { status: 502, body: { code: 'UPSTREAM_UNAVAILABLE', message: 'x' } } });
    const { client } = await mount(<DemoBadge />);
    await advance(10_000);
    expect(callCount(HEALTH)).toBe(1);
    expect(screen.queryByTestId('demo-badge')).toBeNull();
    expect(client.getQueryState(['health'])?.status).toBe('error');
  });

  it('FL-03: skipped while /health is in flight or succeeded within the last minute (dedupe)', async () => {
    const client = testQueryClient();
    let resolve: (v: unknown) => void = () => undefined;
    mockApi({ '/health': () => new Promise((r) => (resolve = r)) });
    expect(warmUpServer(client, true)).toBe(true);
    await flush();
    expect(warmUpServer(client, true)).toBe(false); // in flight
    await act(async () => resolve(health('live')));
    await flush();
    expect(callCount(HEALTH)).toBe(1);
    mockApi({ '/health': health('live') });
    await advance(WARMUP_RECENT_MS - 1_000);
    expect(warmUpServer(client, true)).toBe(false); // recent success
    await advance(2_000);
    expect(warmUpServer(client, true)).toBe(true);
    await flush();
    expect(callCount(HEALTH)).toBe(2);
    expect(warmUpServer(client, false)).toBe(false); // offline
  });

  it('FL-03: returning from a long background right after a recent success is still deduped', async () => {
    const client = testQueryClient();
    await mount(undefined, client);
    // the badge-side /health succeeded a moment ago (e.g. settings screen) → no second ping
    await act(async () => setEnv({ appActive: false }));
    await advance(WARMUP_AFTER_BACKGROUND_MS);
    await act(async () => {
      await client.refetchQueries({ queryKey: ['health'] });
    });
    await act(async () => setEnv({ appActive: true }));
    await flush();
    expect(callCount(HEALTH)).toBe(2);
  });
});
