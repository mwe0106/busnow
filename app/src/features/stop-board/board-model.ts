/**
 * S08 board display rules as pure functions (02 §10-2 "행 표시 상태", 03 §10-3, 05 §16-3). The screen
 * and the row component only draw what these return. Row order is the server's (D8, DS-12): nothing
 * here sorts rows.
 */
import type { TFunction } from 'i18next';

import { type Arrival, safeRouteType, safeRowStatus, safeServiceStatus, type StopBoard, type StopBoardRow } from '@/api/types';
import { kstParts, normalizeHm } from '@/lib/time-format';
import { describeArrival, formatEta } from '@/features/stop-arrivals/format-arrival';

export type RowKind = 'running' | 'ended' | 'notStarted' | 'noBus' | 'error';
/** Display group: 0 running, 1 not running (ended / not started / no bus), 2 error (02 §10-4-4). */
export type RowGroup = 0 | 1 | 2;
export type AlertBlock = 'offline' | 'error' | 'ended' | 'noBus' | null;

export const rowKey = (row: Pick<StopBoardRow, 'route' | 'stop_seq'>) => `${row.route.id}:${row.stop_seq}`;

function minutesOfDay(hm: string): number {
  const [h, m] = hm.split(':').map(Number);
  return h * 60 + m;
}

/** KST minutes since midnight of `nowMs`. */
function kstMinutes(nowMs: number): number {
  const p = kstParts(new Date(nowMs).toISOString());
  return p ? p.h * 60 + p.m : 0;
}

/**
 * Row display state (02 §10-2). "Not started" (03 H21, 05 F17): a night route that has ended, has
 * no arrival, and whose first bus is still ahead today in KST; any other `ended` is "not running".
 */
export function rowKind(row: StopBoardRow, nowMs: number): RowKind {
  if (safeRowStatus(row.status) !== 'ok') return 'error';
  if (row.first) return 'running';
  const service = safeServiceStatus(row.service_status);
  if (service !== 'ended') return 'noBus';
  const first = normalizeHm(row.route.first_bus_time);
  if (safeRouteType(row.route.type) === 'night' && first && kstMinutes(nowMs) < minutesOfDay(first)) {
    return 'notStarted';
  }
  return 'ended';
}

export function rowGroup(kind: RowKind): RowGroup {
  return kind === 'running' ? 0 : kind === 'error' ? 2 : 1;
}

export type BoardItem =
  | { type: 'caption'; key: string }
  | { type: 'group'; key: string; group: 1 | 2 }
  | { type: 'row'; key: string; row: StopBoardRow; kind: RowKind };

/**
 * List items in server order: caption first, then rows, with a group sub-heading before the first
 * row of the "not running" / "error" group — only when there are 2+ groups (03 H20).
 */
export function buildBoardItems(rows: StopBoardRow[], nowMs: number): BoardItem[] {
  if (rows.length === 0) return [];
  const kinds = rows.map((r) => rowKind(r, nowMs));
  const groups = new Set(kinds.map(rowGroup));
  const items: BoardItem[] = [{ type: 'caption', key: 'caption' }];
  let previous: RowGroup | null = null;
  const headed = new Set<RowGroup>();
  rows.forEach((row, i) => {
    const group = rowGroup(kinds[i]);
    if (groups.size > 1 && group !== 0 && group !== previous && !headed.has(group)) {
      headed.add(group);
      items.push({ type: 'group', key: `group-${group}`, group });
    }
    previous = group;
    items.push({ type: 'row', key: rowKey(row), row, kind: kinds[i] });
  });
  return items;
}

/** "지금 운행 중인 버스가 없어요" (EX-16): rows exist but none is running with an arrival. */
export function noneRunning(board: Pick<StopBoard, 'rows'>, nowMs: number): boolean {
  return board.rows.length > 0 && board.rows.every((r) => rowKind(r, nowMs) !== 'running');
}

/** Why the bell is disabled (01 FR-37, 03 §10-3-8): offline > error > not running > no bus. */
export function alertBlock(kind: RowKind, first: Arrival | null, online: boolean): AlertBlock {
  if (!online) return 'offline';
  if (kind === 'error') return 'error';
  if (kind === 'ended' || kind === 'notStarted') return 'ended';
  if (kind === 'noBus' || !first || first.eta_seconds === null) return 'noBus';
  return null;
}

export function alertBlockReason(t: TFunction, block: AlertBlock): string | undefined {
  switch (block) {
    case 'offline':
      return t('alert.disabledOffline');
    case 'error':
      return t('board.disabledError');
    case 'ended':
      return t('board.disabledEnded');
    case 'noBus':
      return t('board.disabledNoBus');
    default:
      return undefined;
  }
}

/** Row error text: quota has its own wording, every other (or unknown) code the general one (A27). */
export function rowErrorText(t: TFunction, errorCode: string | null): string {
  return errorCode === 'UPSTREAM_QUOTA' ? t('board.rowQuota') : t('board.rowError');
}

/** Line 2 for rows without an arrival (ended / not started / no bus / error). */
export function rowStatusText(t: TFunction, row: StopBoardRow, kind: RowKind): string | null {
  const first = normalizeHm(row.route.first_bus_time);
  switch (kind) {
    case 'error':
      return rowErrorText(t, row.error_code);
    case 'ended':
      return first ? t('board.ended', { time: first }) : t('board.endedNoTime');
    case 'notStarted':
      return t('board.notStarted', { time: first ?? '' });
    case 'noBus':
      return t('arrival.noneRunning');
    default:
      return null;
  }
}

/** Line 3 (second bus) for running rows: "다음 11분 후 · 6정거장 전" / "다음 버스 없음" / unknown. */
export function nextText(t: TFunction, first: Arrival, second: Arrival | null): string {
  if (second) return t('board.next', { arrival: describeArrival(t, second).full });
  return first.is_last_bus ? t('arrival.noNext') : t('board.nextUnknown');
}

/** "○○ 방면" in the UI language, or null when the direction is unknown (02 §10-2). */
export function directionText(t: TFunction, direction: string | null | undefined): string | null {
  return direction ? t('route.toward', { name: direction }) : null;
}

/**
 * Move-area label (03 §10-3-8): "472번 간선, 신촌역 방면, 3분 후 도착, 2정거장 전, 다음 버스 11분 후"
 * + ", 도착 알림 켜짐 3분 전" + ", 오래된 정보".
 */
export function rowLabel(
  t: TFunction,
  row: StopBoardRow,
  kind: RowKind,
  opts: { alertMinutes: number | null; stale: boolean },
): string {
  const type = safeRouteType(row.route.type);
  const parts: (string | null)[] = [
    t('board.a11yRoute', { name: row.route.name, type: t(`routeType.${type}`) }),
    directionText(t, row.direction),
  ];
  const firstBus = normalizeHm(row.route.first_bus_time);
  if (kind === 'running' && row.first) {
    const first = row.first;
    if (first.eta_seconds === null) parts.push(t('arrival.unknown'));
    else if (first.eta_seconds < 60) parts.push(t('arrival.soon'));
    else parts.push(t('board.a11yArriving', { time: formatEta(t, first.eta_seconds) }));
    parts.push(first.stops_away != null && first.stops_away >= 1 ? t('arrival.stopsAway', { count: first.stops_away }) : null);
    if (first.is_last_bus) parts.push(t('bus.lastBus'));
    if (row.second && row.second.eta_seconds !== null) {
      parts.push(t('board.a11yNext', { time: formatEta(t, row.second.eta_seconds) }));
    } else if (!row.second) {
      parts.push(first.is_last_bus ? t('arrival.noNext') : t('board.nextUnknown'));
    }
  } else if (kind === 'ended') {
    parts.push(firstBus ? t('board.a11yEnded', { time: firstBus }) : t('board.endedNoTime'));
  } else if (kind === 'notStarted') {
    parts.push(t('board.a11yNotStarted', { time: firstBus ?? '' }));
  } else {
    parts.push(rowStatusText(t, row, kind));
  }
  if (opts.alertMinutes !== null) parts.push(t('board.a11yAlertOn', { min: opts.alertMinutes }));
  if (opts.stale && kind === 'running') parts.push(t('board.a11yStale'));
  return parts.filter(Boolean).join(', ');
}

/**
 * What a row draws, as one string: rows whose signature is unchanged are not re-rendered on a 15 s
 * refresh (NFR-21).
 */
export function rowSignature(
  row: StopBoardRow,
  kind: RowKind,
  extra: { alertMinutes: number | null; stale: boolean; block: AlertBlock },
): string {
  const a = (x: Arrival | null) => (x ? `${x.eta_seconds}/${x.stops_away}/${x.is_last_bus ? 1 : 0}` : '-');
  return [
    kind,
    row.route.name,
    row.route.type,
    row.route.first_bus_time,
    row.direction,
    row.error_code,
    a(row.first),
    a(row.second),
    extra.alertMinutes,
    extra.stale ? 1 : 0,
    extra.block,
  ].join('|');
}
