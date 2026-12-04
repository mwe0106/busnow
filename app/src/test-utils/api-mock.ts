/**
 * fetch stand-in routed by path. Values: a JSON body (200), `{ status, body }`, a function returning
 * either, or a Promise (to keep a request pending). Every call is recorded for assertions.
 */
type Reply = { status: number; body?: unknown };
type Handler = unknown | Reply | ((url: URL, init?: RequestInit) => unknown);

export const fetchMock = jest.fn();

function isReply(v: unknown): v is Reply {
  return typeof v === 'object' && v !== null && 'status' in v && typeof (v as Reply).status === 'number';
}

function toResponse(reply: Reply) {
  return {
    ok: reply.status >= 200 && reply.status < 300,
    status: reply.status,
    json: () => (reply.body === undefined ? Promise.reject(new Error('no json')) : Promise.resolve(reply.body)),
  };
}

export function mockApi(routes: Record<string, Handler>): void {
  fetchMock.mockImplementation(async (input: string, init?: RequestInit) => {
    const url = new URL(input);
    const key = `${(init?.method ?? 'GET').toUpperCase()} ${url.pathname}`;
    const handler = key in routes ? routes[key] : routes[url.pathname];
    if (handler === undefined) return toResponse({ status: 404, body: { code: 'NOT_FOUND', message: 'no mock' } });
    let value = typeof handler === 'function' ? (handler as (u: URL, i?: RequestInit) => unknown)(url, init) : handler;
    value = await value;
    return toResponse(isReply(value) ? value : { status: 200, body: value });
  });
}

/** Paths requested so far (method + pathname + search). */
export function calls(): string[] {
  return fetchMock.mock.calls.map(([input, init]) => {
    const url = new URL(input as string);
    return `${((init as RequestInit | undefined)?.method ?? 'GET').toUpperCase()} ${url.pathname}${url.search}`;
  });
}

export function callCount(fragment: string): number {
  return calls().filter((c) => c.includes(fragment)).length;
}

export function installFetchMock(): void {
  globalThis.fetch = fetchMock as unknown as typeof fetch;
}
