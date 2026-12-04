import { isAllowedBaseUrl } from '@/lib/http-guard';

describe('plain-HTTP guard [SEC-22]', () => {
  it.each(['http://example.com', 'http://10.0.2.2:8000', 'http://localhost:8000', 'http://192.168.0.10:8000', 'https://api.example.com'])(
    'development build allows %s',
    (url) => expect(isAllowedBaseUrl(url, true)).toBe(true),
  );

  it.each(['ftp://x', 'not a url', 'javascript:alert(1)'])('development build still refuses malformed %s', (url) =>
    expect(isAllowedBaseUrl(url, true)).toBe(false),
  );

  it.each(['https://api.example.com', 'HTTPS://api.example.com:8443/v1', ' https://busnow.example.org '])(
    'release build allows %s',
    (url) => expect(isAllowedBaseUrl(url, false)).toBe(true),
  );

  // F-F03: release builds are https-only — no loopback / private-network http exception.
  it.each([
    'http://api.example.com',
    'http://8.8.8.8',
    'http://10.0.2.2:8000',
    'http://localhost:8000',
    'http://127.0.0.1:8000',
    'http://192.168.0.10:8000',
    'http://172.20.1.2',
    'ftp://x',
    'not a url',
  ])('release build refuses %s', (url) => expect(isAllowedBaseUrl(url, false)).toBe(false));
});
