import { checkSearchInput, isNumericId, isUuidV4, parseSeq } from '@/constants/validation';

describe('shared validation (02 §8) [USA-16]', () => {
  it.each([
    ['', 'empty'],
    ['   ', 'empty'],
    ['472', 'ok'],
    [' n47 ', 'ok'],
    ['강남01', 'ok'],
    ['ㄱ', 'ok'],
    ['47!', 'invalid'],
    ['47;', 'invalid'],
    ["47'", 'invalid'],
    ['４７', 'invalid'],
    ['😀', 'invalid'],
    ['1'.repeat(21), 'invalid'],
  ])('search input %p → %s', (raw, kind) => {
    expect(checkSearchInput(raw).kind).toBe(kind);
  });

  it('trims a valid query', () => {
    expect(checkSearchInput(' n47 ')).toEqual({ kind: 'ok', query: 'n47' });
  });

  it('ids are ASCII digits 1–12, uuids are lowercase v4', () => {
    expect(isNumericId('990000001')).toBe(true);
    expect(isNumericId('１')).toBe(false);
    expect(isNumericId('1234567890123')).toBe(false);
    expect(isUuidV4('5f0c2a8e-1b7d-4c3e-9a61-2d8f4b7e0c19')).toBe(true);
    expect(isUuidV4('5F0C2A8E-1B7D-4C3E-9A61-2D8F4B7E0C19')).toBe(false);
    expect(isUuidV4('5f0c2a8e-1b7d-1c3e-9a61-2d8f4b7e0c19')).toBe(false);
  });

  it('seq is an integer 1..500', () => {
    expect(parseSeq('10')).toBe(10);
    expect(parseSeq(500)).toBe(500);
    expect(parseSeq(0)).toBeNull();
    expect(parseSeq('501')).toBeNull();
    expect(parseSeq(1.5)).toBeNull();
    expect(parseSeq(true)).toBeNull();
  });
});
