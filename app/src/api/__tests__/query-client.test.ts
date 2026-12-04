import { ApiError } from '@/api/client';
import { retryDelay, shouldRetry } from '@/api/query-client';

const err = (code: ConstructorParameters<typeof ApiError>[0]) => new ApiError(code, 'x');

describe('retry policy [USA-33]', () => {
  it.each(['NETWORK', 'UPSTREAM_UNAVAILABLE', 'INTERNAL'] as const)('%s retries at most twice [AC-07-6]', (code) => {
    expect(shouldRetry(0, err(code))).toBe(true);
    expect(shouldRetry(1, err(code))).toBe(true);
    expect(shouldRetry(2, err(code))).toBe(false);
  });

  it.each(['UPSTREAM_QUOTA', 'NOT_FOUND', 'VALIDATION_ERROR', 'ALERT_TOO_SOON', 'UNKNOWN', 'CONFIG'] as const)(
    '%s is never retried [AC-07-7]',
    (code) => {
      expect(shouldRetry(0, err(code))).toBe(false);
    },
  );

  it('TIMEOUT (cold server) keeps retrying for about a minute [FR-19]', () => {
    expect(shouldRetry(4, err('TIMEOUT'))).toBe(true);
    expect(shouldRetry(5, err('TIMEOUT'))).toBe(false);
    expect(retryDelay(1, err('TIMEOUT'))).toBe(0);
  });

  it('backs off exponentially for other errors', () => {
    expect(retryDelay(0, err('NETWORK'))).toBe(1000);
    expect(retryDelay(1, err('NETWORK'))).toBe(2000);
  });

  it('does not retry non-API errors', () => {
    expect(shouldRetry(0, new Error('boom'))).toBe(false);
  });
});
