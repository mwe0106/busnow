import { parseStopBoardParams, stopBoardHref } from '@/lib/route-params';

describe('S08 deep link params [AC-08-24] [SEC-21]', () => {
  it('accepts a numeric stop id and a 5-digit ars hint', () => {
    expect(parseStopBoardParams({ stopId: '991000013', ars: '90013' })).toEqual({ stopId: '991000013', arsHint: '90013' });
    expect(parseStopBoardParams({ stopId: '991000013' })).toEqual({ stopId: '991000013', arsHint: null });
  });

  it.each([['abc'], [''], ['1234567890123'], ['12a'], [undefined], [['991000013', '991000014']]])(
    'rejects stop id %j (no request)',
    (stopId) => {
      expect(parseStopBoardParams({ stopId: stopId as string | string[] | undefined })).toBeNull();
    },
  );

  it('ignores a malformed ars hint instead of rejecting the screen', () => {
    expect(parseStopBoardParams({ stopId: '991000013', ars: '9001' })).toEqual({ stopId: '991000013', arsHint: null });
    expect(parseStopBoardParams({ stopId: '991000013', ars: ['90013', '90014'] })).toEqual({ stopId: '991000013', arsHint: null });
  });

  it('builds hrefs, adding ?ars= only for a valid stop number', () => {
    expect(stopBoardHref('991000013', '90013')).toBe('/stops/991000013?ars=90013');
    expect(stopBoardHref('991000191', null)).toBe('/stops/991000191');
    expect(stopBoardHref('991000191', '123')).toBe('/stops/991000191');
  });
});
