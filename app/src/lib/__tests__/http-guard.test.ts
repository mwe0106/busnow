import { isAllowedBaseUrl } from '@/lib/http-guard';

describe('plain-HTTP guard [SEC-22]', () => {
  it('allows anything well-formed in development builds', () => {
    expect(isAllowedBaseUrl('http://example.com', true)).toBe(true);
  });

  it.each(['https://api.example.com', 'http://10.0.2.2:8000', 'http://localhost:8000', 'http://192.168.0.10:8000', 'http://172.20.1.2'])(
    'release build allows %s',
    (url) => expect(isAllowedBaseUrl(url, false)).toBe(true),
  );

  it.each(['http://api.example.com', 'http://8.8.8.8', 'ftp://x', 'not a url', 'http://172.32.0.1'])(
    'release build refuses %s',
    (url) => expect(isAllowedBaseUrl(url, false)).toBe(false),
  );
});
