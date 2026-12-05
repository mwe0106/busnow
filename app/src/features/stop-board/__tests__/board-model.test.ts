import i18n from '@/i18n';
import {
  alertBlock,
  alertBlockReason,
  buildBoardItems,
  directionText,
  nextText,
  noneRunning,
  rowKind,
  rowLabel,
  rowSignature,
  rowStatusText,
} from '@/features/stop-board/board-model';
import { route472 } from '@/test-utils/fixtures';
import {
  arrival,
  board90001,
  board90022,
  board90247Morning,
  board90247Night,
  boardRow,
  route1711,
  routeE01,
  routeN47,
} from '@/test-utils/stop-fixtures';

const AT_0810 = Date.parse('2026-12-03T08:10:00+09:00');
const AT_2333 = Date.parse('2026-12-03T23:33:00+09:00');
const t = i18n.t.bind(i18n);

beforeEach(async () => {
  await i18n.changeLanguage('ko');
});

describe('row display state (02 §10-2 표)', () => {
  it('ok + first → running; error status (or an unknown one) → error', () => {
    expect(rowKind(boardRow(route472, 10), AT_0810)).toBe('running');
    expect(rowKind(board90022().rows[1], AT_0810)).toBe('error');
    expect(rowKind(boardRow(route472, 10, { status: 'weird' as never }), AT_0810)).toBe('error');
  });

  it('ok + no first + ended → ended; a night route before its first bus → not started [AC-08-12]', () => {
    const [, r1711, rN47] = board90247Morning().rows;
    expect(rowKind(r1711, AT_0810)).toBe('ended');
    expect(rowKind(rN47, AT_0810)).toBe('notStarted');
    expect(rowKind(rN47, Date.parse('2026-12-03T23:45:00+09:00'))).toBe('ended');
    expect(rowKind({ ...rN47, route: { ...routeN47, first_bus_time: null } }, AT_0810)).toBe('ended');
  });

  it('ok + no first + running/unknown → no bus', () => {
    expect(rowKind(boardRow(route472, 10, { first: null, second: null }), AT_0810)).toBe('noBus');
    expect(rowKind(boardRow(route472, 10, { first: null, second: null, service_status: 'unknown' }), AT_0810)).toBe('noBus');
  });

  it('status texts for rows without arrivals (ko) [AC-08-12] [AC-08-15]', () => {
    const [, r1711, rN47] = board90247Morning().rows;
    const err = board90022().rows[1];
    expect(rowStatusText(t, r1711, 'ended')).toBe('운행 종료 · 첫차 04:30');
    expect(rowStatusText(t, rN47, 'notStarted')).toBe('운행 전 · 23:30 운행 시작');
    expect(rowStatusText(t, err, 'error')).toBe('정보를 불러오지 못했어요');
    expect(rowStatusText(t, { ...err, error_code: 'UPSTREAM_QUOTA' }, 'error')).toBe('조회 한도를 넘었어요');
    expect(rowStatusText(t, { ...err, error_code: 'SOMETHING_NEW' }, 'error')).toBe('정보를 불러오지 못했어요');
    expect(rowStatusText(t, { ...r1711, route: { ...route1711, first_bus_time: null } }, 'ended')).toBe('운행 종료');
    expect(rowStatusText(t, boardRow(route472, 10, { first: null }), 'noBus')).toBe('운행 중인 버스가 없어요');
  });

  it('second-bus line: next / no next bus (last bus) / unknown', () => {
    const row = boardRow(route472, 10);
    expect(nextText(t, row.first!, row.second)).toBe('다음 11분 후 · 6정거장 전');
    expect(nextText(t, arrival(34, 0, { is_last_bus: true }), null)).toBe('다음 버스 없음');
    expect(nextText(t, arrival(34, 0), null)).toBe('다음 버스 정보 없음');
  });
});

describe('board summary and list items (D8, H20)', () => {
  it('keeps the server order; group headings only when 2+ groups [AC-08-11] [AC-08-12]', () => {
    const names = (rows: ReturnType<typeof buildBoardItems>) =>
      rows.map((i) => (i.type === 'row' ? i.row.route.name : i.type === 'group' ? `#${i.group}` : i.type));
    expect(names(buildBoardItems(board90247Night().rows, AT_2333))).toEqual(['caption', '05', 'N47', '#1', '1711']);
    const single = buildBoardItems(board90001().rows, AT_0810);
    expect(single.filter((i) => i.type === 'group')).toHaveLength(0);
    expect(single.filter((i) => i.type === 'row').map((i) => i.key)).toEqual([
      '990000005:1',
      '990000002:42',
      '990000008:9',
      '990000006:11',
    ]);
    expect(buildBoardItems(board90022().rows, AT_0810).map((i) => i.key)).toEqual([
      'caption',
      '990000001:18',
      'group-2',
      `${routeE01.id}:1`,
    ]);
    // all rows in one non-running group → no heading (03 §10-3-5)
    expect(names(buildBoardItems(board90247Morning().rows.slice(1), AT_0810))).toEqual(['caption', '1711', 'N47']);
    expect(buildBoardItems([], AT_0810)).toEqual([]);
  });

  it('"no buses running" only when rows exist and none is running [AC-08-13] [AC-08-14]', () => {
    expect(noneRunning(board90001(), AT_0810)).toBe(false);
    expect(noneRunning({ rows: board90247Morning().rows.slice(1) }, AT_0810)).toBe(true);
    expect(noneRunning({ rows: [] }, AT_0810)).toBe(false);
  });
});

describe('alert button (FR-37)', () => {
  it('disabled reason priority: offline > error > not running > no bus', () => {
    const running = boardRow(route472, 10);
    expect(alertBlock('running', running.first, true)).toBeNull();
    expect(alertBlock('running', running.first, false)).toBe('offline');
    expect(alertBlock('error', null, false)).toBe('offline');
    expect(alertBlock('error', null, true)).toBe('error');
    expect(alertBlock('ended', null, true)).toBe('ended');
    expect(alertBlock('notStarted', null, true)).toBe('ended');
    expect(alertBlock('noBus', null, true)).toBe('noBus');
    expect(alertBlock('running', arrival(null, 3), true)).toBe('noBus');
    expect(alertBlockReason(t, 'ended')).toBe('운행이 끝나 알림을 설정할 수 없어요');
    expect(alertBlockReason(t, 'offline')).toBe('연결 후 설정할 수 있어요');
    expect(alertBlockReason(t, null)).toBeUndefined();
  });
});

describe('direction wording and labels (FR-42, NFR-25)', () => {
  it.each([
    ['ko', '신촌역 방면'],
    ['en', 'toward 신촌역'],
    ['ja', '신촌역方面'],
    ['zh', '开往신촌역方向'],
  ])('"○○ 방면" is added by the app in %s', async (lang, text) => {
    await i18n.changeLanguage(lang);
    expect(directionText(i18n.t.bind(i18n), '신촌역')).toBe(text);
    expect(directionText(i18n.t.bind(i18n), null)).toBeNull();
  });

  it('move-area label reads route, direction, arrival, next bus [AC-08-26]', () => {
    const row = boardRow(route472, 10);
    expect(rowLabel(t, row, 'running', { alertMinutes: null, stale: false })).toBe(
      '472번 간선, 신촌역 방면, 3분 후 도착, 2정거장 전, 다음 버스 11분 후',
    );
    expect(rowLabel(t, row, 'running', { alertMinutes: 3, stale: true })).toBe(
      '472번 간선, 신촌역 방면, 3분 후 도착, 2정거장 전, 다음 버스 11분 후, 도착 알림 켜짐 3분 전, 오래된 정보',
    );
    const last = boardRow(route472, 10, { first: arrival(30, 0, { is_last_bus: true }), second: null });
    expect(rowLabel(t, last, 'running', { alertMinutes: null, stale: false })).toBe(
      '472번 간선, 신촌역 방면, 곧 도착, 막차, 다음 버스 없음',
    );
    const [, r1711, rN47] = board90247Morning().rows;
    expect(rowLabel(t, r1711, 'ended', { alertMinutes: null, stale: true })).toBe(
      '1711번 지선, 은평차고지 방면, 운행 종료, 첫차 04:30',
    );
    expect(rowLabel(t, rN47, 'notStarted', { alertMinutes: null, stale: false })).toBe(
      'N47번 심야, 수유역 방면, 운행 전, 23:30 운행 시작',
    );
    expect(rowLabel(t, board90022().rows[1], 'error', { alertMinutes: null, stale: false })).toBe(
      'E01번 기타, 정보를 불러오지 못했어요',
    );
  });

  it('English label [AC-08-25] [AC-08-26]', async () => {
    await i18n.changeLanguage('en');
    const en = i18n.t.bind(i18n);
    expect(rowLabel(en, boardRow(route472, 10), 'running', { alertMinutes: null, stale: false })).toBe(
      'Bus 472, Trunk, toward 신촌역, Arriving in 3 min, 2 stops away, next bus Arriving in 11 min',
    );
  });

  it('signature changes only with what the row draws (NFR-21)', () => {
    const extra = { alertMinutes: null, stale: false, block: null };
    const a = boardRow(route472, 10);
    expect(rowSignature(a, 'running', extra)).toBe(
      rowSignature({ ...a, first: { ...a.first!, message: 'x' } }, 'running', extra),
    );
    expect(rowSignature(a, 'running', extra)).not.toBe(rowSignature({ ...a, first: arrival(150, 2) }, 'running', extra));
    expect(rowSignature(a, 'running', extra)).not.toBe(rowSignature(a, 'running', { ...extra, alertMinutes: 3 }));
  });
});
