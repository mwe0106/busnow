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

/** Stop search (02 §10-3-1): letters, digits and ASCII spaces only (no `-`), same as the server. */
export const STOP_SEARCH_PATTERN = /^[0-9A-Za-z가-힣ㄱ-ㅎㅏ-ㅣ ]{1,20}$/;
/** 5-digit stop number printed on the sign (ARS). */
export const ARS_PATTERN = /^[0-9]{5}$/;
export const STOP_NAME_MIN_LENGTH = 2;

export type StopSearchCheck =
  | { kind: 'empty' }
  | { kind: 'invalid' }
  /** 1–4 digits: no request; suggests searching routes with `digits` (EX-14, FR-31). */
  | { kind: 'arsShort'; digits: string }
  | { kind: 'arsLong' }
  | { kind: 'nameShort' }
  /** `query` is sent (spaces removed); `display` is the trimmed input for messages. */
  | { kind: 'ok'; mode: 'ars' | 'name'; query: string; display: string };

/** Classifies stop-tab input exactly like the server's checks ①–④, so invalid input sends nothing. */
export function checkStopSearchInput(raw: string): StopSearchCheck {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return { kind: 'empty' };
  if (raw.length > SEARCH_MAX_LENGTH || !STOP_SEARCH_PATTERN.test(trimmed)) return { kind: 'invalid' };
  const norm = trimmed.replace(/ /g, '');
  if (/^[0-9]+$/.test(norm)) {
    if (norm.length < 5) return { kind: 'arsShort', digits: norm };
    if (norm.length > 5) return { kind: 'arsLong' };
    return { kind: 'ok', mode: 'ars', query: norm, display: norm };
  }
  if (norm.length < STOP_NAME_MIN_LENGTH) return { kind: 'nameShort' };
  return { kind: 'ok', mode: 'name', query: norm, display: trimmed };
}

export function isArsId(value: unknown): value is string {
  return typeof value === 'string' && ARS_PATTERN.test(value);
}
