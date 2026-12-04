import { notificationHref, parseNotificationData } from '@/features/alerts/notification-data';

const good = {
  type: 'arrival_alert',
  alert_id: '0b8e4f6a-3c2d-4e1f-8a7b-9c6d5e4f3a21',
  route_id: '990000001',
  stop_id: '991000014',
  stop_seq: 10,
};

describe('notification payload [SEC-21] [AC-04-3]', () => {
  it('turns a valid payload into the route deep link with stop and seq', () => {
    const data = parseNotificationData(good);
    expect(data).toEqual(good);
    expect(notificationHref(data!)).toBe('/routes/990000001?stop=991000014&seq=10');
  });

  it.each([
    null,
    'x',
    [],
    { ...good, type: 'other' },
    { ...good, route_id: '../settings' },
    { ...good, stop_id: 'abc' },
    { ...good, stop_seq: '10' },
    { ...good, stop_seq: 0 },
    { ...good, alert_id: 'nope' },
  ])('ignores %p', (raw) => {
    expect(parseNotificationData(raw)).toBeNull();
  });
});
