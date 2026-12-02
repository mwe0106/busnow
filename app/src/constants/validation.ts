/**
 * Input rules shared with the server (02 §8). Keep in sync with server/app/validation.py.
 * ASCII digits only (`[0-9]`, not `\d`) so full-width digits are rejected like on the server.
 */
export const SEARCH_MAX_LENGTH = 20;
export const SEARCH_PATTERN = /^[0-9A-Za-z가-힣ㄱ-ㅎㅏ-ㅣ-]{1,20}$/;
export const NUMERIC_ID_PATTERN = /^[0-9]{1,12}$/;
export const UUID_V4_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const SEQ_MIN = 1;
export const SEQ_MAX = 500;

export type SearchCheck = { kind: 'empty' } | { kind: 'invalid' } | { kind: 'ok'; query: string };

/** Classifies raw search input: blank → no request, disallowed characters → no request + message. */
export function checkSearchInput(raw: string): SearchCheck {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return { kind: 'empty' };
  if (raw.length > SEARCH_MAX_LENGTH || !SEARCH_PATTERN.test(trimmed)) return { kind: 'invalid' };
  return { kind: 'ok', query: trimmed };
}

export function isNumericId(value: unknown): value is string {
  return typeof value === 'string' && NUMERIC_ID_PATTERN.test(value);
}

export function isUuidV4(value: unknown): value is string {
  return typeof value === 'string' && UUID_V4_PATTERN.test(value);
}

/** Accepts an integer 1..500 given as a number or a canonical decimal string ("10", not "010"/"1e1"). */
export function parseSeq(value: unknown): number | null {
  let n: number;
  if (typeof value === 'number') n = value;
  else if (typeof value === 'string' && /^[1-9][0-9]{0,2}$/.test(value)) n = Number(value);
  else return null;
  return Number.isInteger(n) && n >= SEQ_MIN && n <= SEQ_MAX ? n : null;
}
