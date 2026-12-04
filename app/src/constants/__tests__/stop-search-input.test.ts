import { checkStopSearchInput, isArsId } from '@/constants/validation';
import { routeTabCrossHint, stopTabCrossHint } from '@/features/search/cross-hint';

describe('stop search input (02 §10-3-1, EX-14)', () => {
  it.each([
    ['', { kind: 'empty' }],
    ['   ', { kind: 'empty' }],
    ['472', { kind: 'arsShort', digits: '472' }],
    ['9000', { kind: 'arsShort', digits: '9000' }],
    ['9 0 0', { kind: 'arsShort', digits: '900' }],
    ['123456', { kind: 'arsLong' }],
    ['90001', { kind: 'ok', mode: 'ars', query: '90001', display: '90001' }],
    ['01234', { kind: 'ok', mode: 'ars', query: '01234', display: '01234' }],
    ['역', { kind: 'nameShort' }],
    ['a', { kind: 'nameShort' }],
    ['강남역', { kind: 'ok', mode: 'name', query: '강남역', display: '강남역' }],
    [' 서울 역 ', { kind: 'ok', mode: 'name', query: '서울역', display: '서울 역' }],
    ['ㄱㄴ', { kind: 'ok', mode: 'name', query: 'ㄱㄴ', display: 'ㄱㄴ' }],
    ['a-b', { kind: 'invalid' }],
    ['!!', { kind: 'invalid' }],
    ['９０００１', { kind: 'invalid' }],
    ['가'.repeat(21), { kind: 'invalid' }],
  ])('%j → %j [AC-08-7] [AC-08-27]', (input, expected) => {
    expect(checkStopSearchInput(input)).toEqual(expected);
  });

  it('ARS hint pattern: exactly 5 ASCII digits', () => {
    expect(isArsId('90013')).toBe(true);
    expect(isArsId('9001')).toBe(false);
    expect(isArsId('900134')).toBe(false);
    expect(isArsId(null)).toBe(false);
    expect(isArsId(90013)).toBe(false);
  });
});

describe('cross-tab hints (D6, FR-31)', () => {
  it('routes tab: 5-digit number with no route → stop number hint [AC-08-5]', () => {
    expect(routeTabCrossHint('90001', 0)).toBe('90001');
    expect(routeTabCrossHint('90001', 1)).toBeNull();
    expect(routeTabCrossHint('9000', 0)).toBeNull();
    expect(routeTabCrossHint('N47', 0)).toBeNull();
    expect(routeTabCrossHint('90001', undefined)).toBeNull();
  });

  it('stops tab: 1–4 digits → route hint, nothing else [AC-08-4]', () => {
    expect(stopTabCrossHint(checkStopSearchInput('472'))).toBe('472');
    expect(stopTabCrossHint(checkStopSearchInput('123456'))).toBeNull();
    expect(stopTabCrossHint(checkStopSearchInput('역'))).toBeNull();
    expect(stopTabCrossHint(checkStopSearchInput('90001'))).toBeNull();
  });
});
