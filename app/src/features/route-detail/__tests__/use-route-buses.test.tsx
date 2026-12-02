import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { POLL_INTERVAL_MS } from '@/constants/config';
import { useRouteBuses } from '@/features/route-detail/use-route-buses';
import { callCount, fetchMock, installFetchMock, mockApi } from '@/test-utils/api-mock';
import { resetEnv, setEnv } from '@/test-utils/env';
import { buses472 } from '@/test-utils/fixtures';
import { testQueryClient } from '@/test-utils/render';

installFetchMock();

const BUSES = '/routes/990000001/buses';

async function renderBuses() {
  const client = testQueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const hook = await renderHook(() => useRouteBuses('990000001'), { wrapper });
  await flush();
  return { ...hook, client };
}

async function flush() {
  for (let i = 0; i < 5; i += 1) {
    await act(async () => {
      jest.advanceTimersByTime(0); // TanStack Query batches notifications with setTimeout(0)
    });
  }
}

async function advance(ms: number) {
  await act(async () => {
    jest.advanceTimersByTime(ms);
  });
  await flush();
}

beforeEach(() => {
  jest.useFakeTimers();
  resetEnv();
  mockApi({ [BUSES]: () => buses472() });
});
afterEach(() => {
  jest.useRealTimers();
  fetchMock.mockReset();
});

describe('useRouteBuses polling [USA-33]', () => {
  it('requests once, then exactly once every 15 s while active [AC-02-2]', async () => {
    const { result } = await renderBuses();
    expect(callCount(BUSES)).toBe(1);
    expect(result.current.data?.buses).toHaveLength(3);
    await advance(POLL_INTERVAL_MS - 1);
    expect(callCount(BUSES)).toBe(1);
    await advance(1);
    expect(callCount(BUSES)).toBe(2);
    // the 15 s timer restarts when each response lands (TanStack Query), hence a few ms of slack
    await advance(POLL_INTERVAL_MS);
    await advance(POLL_INTERVAL_MS);
    expect(callCount(BUSES)).toBe(4); // ≈45 s: initial + 3
  });

  it('no requests in the background; one right away on return, then every 15 s [AC-02-3]', async () => {
    await renderBuses();
    expect(callCount(BUSES)).toBe(1);
    await act(async () => setEnv({ screenActive: false }));
    await advance(60_000);
    expect(callCount(BUSES)).toBe(1);
    await act(async () => setEnv({ screenActive: true }));
    await act(async () => undefined);
    expect(callCount(BUSES)).toBe(2);
    await advance(POLL_INTERVAL_MS);
    expect(callCount(BUSES)).toBe(3);
  });

  it('no requests while offline; one right away when back online [AC-07-1] [AC-07-2]', async () => {
    const { result } = await renderBuses();
    await act(async () => setEnv({ online: false }));
    await advance(45_000);
    expect(callCount(BUSES)).toBe(1);
    expect(result.current.data?.buses).toHaveLength(3); // last data kept
    await act(async () => setEnv({ online: true }));
    await act(async () => undefined);
    expect(callCount(BUSES)).toBe(2);
  });

  it('aborts the request on unmount and does not update state afterwards [AC-02-4]', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    let signal: AbortSignal | undefined;
    fetchMock.mockImplementation((_url: string, init: RequestInit) => {
      signal = init.signal ?? undefined;
      return new Promise((_, reject) => init.signal?.addEventListener('abort', () => reject(new Error('aborted'))));
    });
    const { unmount } = await renderBuses();
    expect(signal?.aborted).toBe(false);
    await act(async () => unmount());
    expect(signal?.aborted).toBe(true);
    await advance(30_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });
});
