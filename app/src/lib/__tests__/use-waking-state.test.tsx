import { act, renderHook } from '@testing-library/react-native';

import { WAKING_GIVE_UP_MS, WAKING_SHOW_AFTER_MS } from '@/constants/config';
import { useWakingState } from '@/lib/use-waking-state';

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

it('idle before 3 s, waking after 3 s, gives up after 60 s [AC-07-4] [AC-07-5]', async () => {
  const { result, rerender } = await renderHook(({ waiting }: { waiting: boolean }) => useWakingState(waiting), {
    initialProps: { waiting: true },
  });
  await act(async () => jest.advanceTimersByTime(WAKING_SHOW_AFTER_MS - 100));
  expect(result.current).toBe('idle');
  await act(async () => jest.advanceTimersByTime(100));
  expect(result.current).toBe('waking');
  await act(async () => jest.advanceTimersByTime(WAKING_GIVE_UP_MS - WAKING_SHOW_AFTER_MS));
  expect(result.current).toBe('gaveUp');
  await rerender({ waiting: false });
  expect(result.current).toBe('idle');
});
