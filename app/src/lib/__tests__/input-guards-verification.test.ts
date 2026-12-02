/**
 * Verification stage (06 SEC-21, SEC-22, SEC-24, USA-14·29·30): extra hostile inputs for the deep-link,
 * notification and plain-HTTP guards, and i18n checks added by the test agent.
 */
import i18n from '@/i18n';
import { parseNotificationData } from '@/features/alerts/notification-data';
import { resources } from '@/i18n/resources';
import { isAllowedBaseUrl } from '@/lib/http-guard';
import { parseRouteParams, parseStopParams } from '@/lib/route-params';

describe('deep-link parameters reject hostile input [SEC-21]', () => {
  it.each([
    ['../settings'],
    ['990000001%2F..'],
    ['990000001/..'],
    ['１２３'],
    ['990000001 '],
    ['990000001\n'],
    ['1'.repeat(13)],
    ['9'.repeat(10_000)],
    [''],
    ['0x1F'],
    ['-1'],
  ])('routeId %p → null', (routeId) => {
    expect(parseRouteParams({ routeId })).toBeNull();
  });

  it.each([
    [{ routeId: ['990000001', '990000002'] }],
    [{ routeId: '990000001', stop: ['1', '2'] }],
    [{ routeId: '990000001', seq: ['1', '2'] }],
    [{ routeId: '990000001', stop: 'abc' }],
    [{ routeId: '990000001', seq: '0' }],
    [{ routeId: '990000001', seq: '501' }],
    [{ routeId: '990000001', seq: '010' }],
    [{ routeId: '990000001', seq: '1e1' }],
    [{ routeId: '990000001', seq: '10.0' }],
    [{ routeId: '990000001', seq: 'x'.repeat(10_000) }],
  ])('%p → null', (raw) => {
    expect(parseRouteParams(raw)).toBeNull();
  });

  it('stop screen needs a valid stop id', () => {
    expect(parseStopParams({ routeId: '990000001', stopId: undefined })).toBeNull();
    expect(parseStopParams({ routeId: '990000001', stopId: '991000014', seq: '10' })).toEqual({
      routeId: '990000001',
      stopId: '991000014',
      seq: 10,
    });
  });
});

describe('notification payload [SEC-21]', () => {
  const valid = {
    type: 'arrival_alert',
    alert_id: '3ae4971b-82ce-4a94-afd9-bdc307b337cf',
    route_id: '990000001',
    stop_id: '991000014',
    stop_seq: 10,
  };
  it.each([
    [{ ...valid, type: 'other' }],
    [{ ...valid, alert_id: valid.alert_id.toUpperCase() }],
    [{ ...valid, route_id: '../settings' }],
    [{ ...valid, stop_seq: '10' }],
    [{ ...valid, stop_seq: 10.5 }],
    [{ ...valid, stop_seq: 0 }],
    [{ ...valid, route_id: 990000001 }],
    [[valid]],
    ['{"type":"arrival_alert"}'],
    [null],
  ])('%p → ignored', (raw) => {
    expect(parseNotificationData(raw)).toBeNull();
  });

  it('extra fields are dropped, only the documented ones are used', () => {
    expect(parseNotificationData({ ...valid, url: 'https://evil.example', action: 'delete' })).toEqual(valid);
  });
});

describe('plain-HTTP guard bypass attempts in release builds [SEC-22]', () => {
  it.each([
    'http://10.0.0.1@evil.example',
    'http://localhost@evil.example',
    'http://localhost.evil.example',
    'http://192.168.0.1.nip.io',
    'http://10.evil.example',
    'http://evil.example#@10.0.0.1',
    'http://172.15.0.1',
    'http://169.254.169.254',
    'HTTP://evil.example',
    'javascript:alert(1)',
    'http://[::1]:8000',
  ])('refuses %s', (url) => {
    expect(isAllowedBaseUrl(url, false)).toBe(false);
  });

  it.each(['HTTPS://api.example.com', ' https://busnow.example.org/ '])('allows %s', (url) => {
    expect(isAllowedBaseUrl(url, false)).toBe(true);
  });

  // F-F03 (orchestrator decision): release builds are https-only, so loopback / private http is refused too.
  it.each(['http://127.0.0.1:8000/', ' http://192.168.10.20:8000 '])('refuses private-network http %s', (url) => {
    expect(isAllowedBaseUrl(url, false)).toBe(false);
  });
});

describe('external text is shown as text [SEC-24]', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('ko');
  });
  it('a stop name that looks like a placeholder or markup is not interpreted', () => {
    expect(i18n.t('search.empty', { query: '{{count}}' })).toBe('"{{count}}" 노선을 찾지 못했어요');
    expect(i18n.t('alert.notificationBody', { min: 3, stop: '<b>$t(common.close)</b>' })).toBe(
      '3분 후 <b>$t(common.close)</b> 정류장에 도착해요',
    );
  });
});

type Tree = { [k: string]: string | Tree };
function entries(value: string | Tree, prefix = ''): [string, string][] {
  if (typeof value === 'string') return [[prefix, value]];
  return Object.entries(value).flatMap(([k, v]) => entries(v, prefix ? `${prefix}.${k}` : k));
}

describe('translations [USA-29] [USA-14]', () => {
  const ko = new Map(entries(resources.ko as unknown as Tree));

  it.each(['en', 'ja', 'zh'] as const)('%s: no value left in Korean (missing translation)', (lang) => {
    const hangul = /[가-힣]/;
    // Language names and the Korean data-source label may legitimately stay Korean.
    const allowed = new Set(['languageName.ko']);
    const left = entries(resources[lang] as unknown as Tree).filter(([k, v]) => !allowed.has(k) && hangul.test(v));
    expect(left).toEqual([]);
  });

  it.each(['en', 'ja', 'zh'] as const)('%s: _one/_other plural pairs exist for every plural key', (lang) => {
    const keys = entries(resources[lang] as unknown as Tree).map(([k]) => k);
    for (const k of keys.filter((x) => x.endsWith('_one'))) expect(keys).toContain(k.replace(/_one$/, '_other'));
    expect(keys.length).toBe(ko.size);
  });

  it.each(Object.keys(resources))('%s: every error code shown to users has a message', (lang) => {
    const errors = (resources as unknown as Record<string, { error: Record<string, string> }>)[lang].error;
    for (const code of ['NETWORK', 'TIMEOUT', 'INTERNAL', 'UPSTREAM_UNAVAILABLE', 'UNKNOWN', 'NOT_FOUND', 'UPSTREAM_QUOTA']) {
      expect({ code, ok: typeof errors[code] === 'string' && errors[code].trim().length > 0 }).toEqual({ code, ok: true });
    }
  });
});

// No @types/node in this project: minimal shapes for the two Node modules used below.
type Fs = {
  readdirSync(dir: string): string[];
  statSync(file: string): { isDirectory(): boolean };
  readFileSync(file: string, encoding: 'utf8'): string;
};
type PathMod = { join(...parts: string[]): string; resolve(...parts: string[]): string; relative(a: string, b: string): string };
declare const __dirname: string;
const fs = require('fs') as Fs;
const path = require('path') as PathMod;

describe('no hard-coded user-facing CJK text outside resources [USA-30]', () => {
  const root = path.resolve(__dirname, '..', '..');
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const name of fs.readdirSync(dir)) {
      const full = path.join(dir, name);
      if (fs.statSync(full).isDirectory()) {
        if (!['__tests__', 'test-utils'].includes(name)) walk(full);
      } else if (/\.tsx?$/.test(name) && !full.endsWith(path.join('i18n', 'resources.ts'))) files.push(full);
    }
  };
  walk(root);

  it('source files (comments and the shared validation regex excluded)', () => {
    const cjk = /[가-힣ㄱ-ㆎ぀-ヿ一-鿿]/;
    const hits: string[] = [];
    for (const file of files) {
      const code = fs
        .readFileSync(file, 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/(^|[^:])\/\/.*$/gm, '$1');
      code.split('\n').forEach((line: string, i: number) => {
        if (cjk.test(line) && !/SEARCH_PATTERN/.test(line)) hits.push(`${path.relative(root, file)}:${i + 1}: ${line.trim()}`);
      });
    }
    expect(files.length).toBeGreaterThan(50);
    expect(hits).toEqual([]);
  });
});
