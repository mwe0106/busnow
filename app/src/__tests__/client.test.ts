import { ApiError, apiGet } from '@/api/client';

const fetchMock = jest.fn();
globalThis.fetch = fetchMock as unknown as typeof fetch;

function respond(status: number, body: unknown) {
  return Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    json: () => (body === undefined ? Promise.reject(new Error('no json')) : Promise.resolve(body)),
  });
}

afterEach(() => fetchMock.mockReset());

it('builds the query string and returns JSON', async () => {
  fetchMock.mockReturnValueOnce(respond(200, [{ id: '1' }]));
  await expect(apiGet('/routes', { q: '472', skip: undefined })).resolves.toEqual([{ id: '1' }]);
  expect(fetchMock.mock.calls[0][0]).toMatch(/\/routes\?q=472$/);
});

it('maps the server error code', async () => {
  fetchMock.mockReturnValueOnce(respond(503, { code: 'UPSTREAM_QUOTA', message: 'quota' }));
  await expect(apiGet('/routes', { q: '472' })).rejects.toMatchObject({
    code: 'UPSTREAM_QUOTA',
    status: 503,
  });
});

it('treats a non-JSON error page as UNKNOWN, a bare 404 as NOT_FOUND', async () => {
  fetchMock.mockReturnValueOnce(respond(502, undefined));
  await expect(apiGet('/x')).rejects.toMatchObject({ code: 'UNKNOWN' });
  fetchMock.mockReturnValueOnce(respond(404, undefined));
  await expect(apiGet('/x')).rejects.toMatchObject({ code: 'NOT_FOUND' });
});

it('turns a network failure into NETWORK', async () => {
  fetchMock.mockReturnValueOnce(Promise.reject(new TypeError('Network request failed')));
  const error: unknown = await apiGet('/routes').catch((e: unknown) => e);
  expect(error).toBeInstanceOf(ApiError);
  expect((error as ApiError).code).toBe('NETWORK');
});
