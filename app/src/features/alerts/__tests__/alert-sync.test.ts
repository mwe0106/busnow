import i18n from '@/i18n';
import { applyPlans, buildNotification, syncWithServer } from '@/features/alerts/alert-service';
import { alertsStore, cleanupAlerts, type LocalAlert } from '@/features/alerts/alerts-store';
import * as notifications from '@/features/alerts/notifications';
import { reconcileAlerts } from '@/features/alerts/reconcile';
import { computeScheduleAt } from '@/features/alerts/schedule';
import { clock } from '@/lib/clock';
import { alert } from '@/test-utils/fixtures';

const NOW = Date.parse('2026-12-03T08:10:00+09:00');
const n = jest.mocked(notifications);

function local(partial: Partial<LocalAlert> = {}): LocalAlert {
  return {
    alert: alert(),
    notificationId: 'n-1',
    scheduledFor: new Date(NOW + 432_000).toISOString(),
    notified: false,
    syncedAt: new Date(NOW).toISOString(),
    ...partial,
  };
}

beforeEach(() => {
  jest.spyOn(clock, 'now').mockReturnValue(NOW);
  jest.clearAllMocks();
  alertsStore.reset();
});

describe('schedule time (02 §6) [AC-04-1]', () => {
  it('fires at now + eta − minutes before', () => {
    expect(computeScheduleAt(NOW, { last_eta_seconds: 612, minutes_before: 3 })).toBe(NOW + 432_000);
  });
  it('does not schedule when that moment has passed or eta is unknown', () => {
    expect(computeScheduleAt(NOW, { last_eta_seconds: 180, minutes_before: 3 })).toBeNull();
    expect(computeScheduleAt(NOW, { last_eta_seconds: null, minutes_before: 3 })).toBeNull();
  });
});

describe('server sync and dedupe', () => {
  it('triggered on the server → cancels the scheduled one and shows exactly once [AC-04-2]', async () => {
    i18n.changeLanguage('ko');
    alertsStore.set(() => [local()]);
    const triggered = alert({ status: 'triggered', triggered_at: new Date(NOW).toISOString(), last_eta_seconds: 170 });
    await syncWithServer(i18n.t, [triggered]);
    expect(n.cancelScheduled).toHaveBeenCalledWith('n-1');
    expect(n.presentNow).toHaveBeenCalledTimes(1);
    expect(n.presentNow.mock.calls[0][0]).toMatchObject({
      title: '472번 버스',
      body: expect.stringContaining('2분 후'),
      data: { type: 'arrival_alert', alert_id: triggered.id },
    });
    expect(alertsStore.get()[0]).toMatchObject({ notified: true, alert: { status: 'triggered' } });

    await syncWithServer(i18n.t, [triggered]); // second sync: no second notification
    expect(n.presentNow).toHaveBeenCalledTimes(1);
  });

  it('does not show again when the scheduled notification already fired', () => {
    const fired = local({ scheduledFor: new Date(NOW - 1000).toISOString() });
    const [plan] = reconcileAlerts([fired], [alert({ status: 'triggered' })], NOW);
    expect(plan).toMatchObject({ present: false, next: { notified: true } });
    // and an already-fired alert is not re-scheduled while still active on the server
    const [again] = reconcileAlerts([fired], [alert({ status: 'active', last_eta_seconds: 400 })], NOW);
    expect(again.scheduleAt).toBeNull();
  });

  it('expired on the server, or missing after a server restart → expired, no notification [AC-04-8]', () => {
    const [expired] = reconcileAlerts([local()], [alert({ status: 'expired' })], NOW);
    expect(expired).toMatchObject({ cancel: 'n-1', present: false, next: { alert: { status: 'expired' } } });
    const [missing] = reconcileAlerts([local()], [], NOW);
    expect(missing).toMatchObject({ cancel: 'n-1', present: false, next: { alert: { status: 'expired' } } });
  });

  it('re-schedules an active alert when the eta moved', async () => {
    alertsStore.set(() => [local()]);
    await syncWithServer(i18n.t, [alert({ last_eta_seconds: 900 })]);
    expect(n.cancelScheduled).toHaveBeenCalledWith('n-1');
    expect(n.scheduleAt).toHaveBeenCalledWith(new Date(NOW + 720_000), expect.any(Object));
    expect(alertsStore.get()[0].notificationId).toBe('scheduled-id');
  });

  it('startup cleanup drops expired, cancelled and day-old triggered alerts', () => {
    const day = 24 * 3600 * 1000;
    const kept = cleanupAlerts(
      [
        local(),
        local({ alert: alert({ id: '1b8e4f6a-3c2d-4e1f-8a7b-9c6d5e4f3a21', status: 'expired' }) }),
        local({
          alert: alert({ id: '2b8e4f6a-3c2d-4e1f-8a7b-9c6d5e4f3a21', status: 'triggered', triggered_at: new Date(NOW - day - 1).toISOString() }),
        }),
        local({
          alert: alert({ id: '3b8e4f6a-3c2d-4e1f-8a7b-9c6d5e4f3a21', status: 'triggered', triggered_at: new Date(NOW - 1000).toISOString() }),
        }),
      ],
      NOW,
    );
    expect(kept.map((i) => i.alert.status)).toEqual(['active', 'triggered']);
  });

  it('notification text has no device id or alert id [SEC-24]', () => {
    const content = buildNotification(i18n.t, alert(), 'scheduled');
    expect(`${content.title} ${content.body}`).not.toMatch(/[0-9a-f]{8}-/);
  });

  it('applyPlans keeps alerts added while a sync was running', async () => {
    const other = local({ alert: alert({ id: '4b8e4f6a-3c2d-4e1f-8a7b-9c6d5e4f3a21' }) });
    alertsStore.set(() => [other]);
    await applyPlans(i18n.t, [{ next: local(), cancel: null, present: false, scheduleAt: null }]);
    expect(alertsStore.get()).toHaveLength(2);
  });
});
