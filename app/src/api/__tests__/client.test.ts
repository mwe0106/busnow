import { ApiError, apiDelete, apiGet, apiPost, runtime } from '@/api/client';
import { REQUEST_TIMEOUT_MS } from '@/constants/config';

const fetchMock = jest.fn();
globalThis.fetch = fetchMock as unknown as typeof fetch;

function respond(status: number, body: unknown) {
  return Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    json: () => (body === undefined ? Promise.reject(new Error('no json')) : Promise.resolve(body)),
  });
}

afterEach(() => {
  fetchMock.mockReset();
  runtime.isDev = true;
});

it('builds the query string and returns JSON', async () => {
  fetchMock.mockReturnValueOnce(respond(200, [{ id: '1' }]));
  await expect(apiGet('/routes', { q: '472', skip: undefined })).resolves.toEqual([{ id: '1' }]);
  expect(fetchMock.mock.calls[0][0]).toMatch(/\/routes\?q=472$/);
});

it.each([
  [503, 'UPSTREAM_QUOTA'],
  [502, 'UPSTREAM_UNAVAILABLE'],
  [422, 'VALIDATION_ERROR'],
  [409, 'ALERT_TOO_SOON'],
  [409, 'ALERT_NOT_IN_SERVICE'],
  [409, 'ALERT_LIMIT'],
  [409, 'ALERT_DUPLICATE'],
  [503, 'ALERT_CAPACITY'],
  [413, 'PAYLOAD_TOO_LARGE'],
  [405, 'METHOD_NOT_ALLOWED'],
  [500, 'INTERNAL'],
])('maps HTTP %s %s to the same code', async (status, code) => {
  fetchMock.mockReturnValueOnce(respond(status, { code, message: '__SERVER_MSG__' }));
  const error = (await apiGet('/routes', { q: '472' }).catch((e: unknown) => e)) as ApiError;
  expect(error).toMatchObject({ code, status });
  // the server message is for developers only and is not carried into the app (SEC-24)
  expect(error.message).not.toContain('__SERVER_MSG__');
});

it('treats a non-JSON error page as UNKNOWN, a bare 404 as NOT_FOUND, an unknown code as UNKNOWN', async () => {
  fetchMock.mockReturnValueOnce(respond(502, undefined));
  await expect(apiGet('/x')).rejects.toMatchObject({ code: 'UNKNOWN' });
  fetchMock.mockReturnValueOnce(respond(404, undefined));
  await expect(apiGet('/x')).rejects.toMatchObject({ code: 'NOT_FOUND' });
  fetchMock.mockReturnValueOnce(respond(400, { code: 'SOMETHING_NEW', message: 'x' }));
  await expect(apiGet('/x')).rejects.toMatchObject({ code: 'UNKNOWN' });
});

it('turns a network failure into NETWORK', async () => {
  fetchMock.mockReturnValueOnce(Promise.reject(new TypeError('Network request failed')));
  const error: unknown = await apiGet('/routes').catch((e: unknown) => e);
  expect(error).toBeInstanceOf(ApiError);
  expect((error as ApiError).code).toBe('NETWORK');
});

it('times out after 10 s with TIMEOUT', async () => {
  jest.useFakeTimers();
  fetchMock.mockImplementationOnce(
    (_url: string, init: RequestInit) =>
      new Promise((_, reject) => init.signal?.addEventListener('abort', () => reject(new Error('aborted')))),
  );
  const pending = apiGet('/routes').catch((e: unknown) => e);
  jest.advanceTimersByTime(REQUEST_TIMEOUT_MS);
  await expect(pending).resolves.toMatchObject({ code: 'TIMEOUT' });
  jest.useRealTimers();
});

it('re-throws a caller abort unchanged so the query ignores it [AC-02-4]', async () => {
  const controller = new AbortController();
  fetchMock.mockImplementationOnce(
    (_url: string, init: RequestInit) =>
      new Promise((_, reject) => init.signal?.addEventListener('abort', () => reject(new Error('aborted')))),
  );
  const pending = apiGet('/routes/1/buses', {}, controller.signal).catch((e: unknown) => e);
  controller.abort();
  const error = await pending;
  expect(error).not.toBeInstanceOf(ApiError);
  expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(true);
});

it('POSTs JSON and DELETE resolves on 204 without a body', async () => {
  fetchMock.mockReturnValueOnce(respond(201, { id: 'a' }));
  await expect(apiPost('/alerts', { x: 1 })).resolves.toEqual({ id: 'a' });
  const [, init] = fetchMock.mock.calls[0];
  expect(init).toMatchObject({ method: 'POST', body: '{"x":1}' });
  expect(init.headers['Content-Type']).toBe('application/json');

  fetchMock.mockReturnValueOnce(respond(204, undefined));
  await expect(apiDelete('/alerts/a', { device_id: 'd' })).resolves.toBeUndefined();
  expect(fetchMock.mock.calls[1][1].method).toBe('DELETE');
});

it('refuses an http:// server in a release build without sending anything [SEC-22] (F-F03)', async () => {
  runtime.isDev = false;
  // The test base URL is http://localhost:8000. Release builds are https-only, loopback included.
  await expect(apiGet('/routes', { q: '1' })).rejects.toMatchObject({ code: 'CONFIG' });
  expect(fetchMock).not.toHaveBeenCalled();
});

it('allows the same http:// server in a development build [SEC-22]', async () => {
  runtime.isDev = true;
  fetchMock.mockReturnValueOnce(respond(200, []));
  await expect(apiGet('/routes', { q: '1' })).resolves.toEqual([]);
});
