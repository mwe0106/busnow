"""In-memory alert storage. Empty at startup; a restart forgets every alert (02 §4-10)."""

from dataclasses import dataclass
from datetime import datetime, timedelta

from app.clock import iso_kst
from app.schemas import Alert, AlertStatus


@dataclass
class AlertRecord:
    id: str
    device_id: str  # stored only; never returned in API responses
    route_id: str
    route_name: str
    stop_id: str
    stop_seq: int
    stop_name: str
    ars_id: str | None
    minutes_before: int
    status: AlertStatus
    created_at: datetime
    expires_at: datetime
    last_checked_at: datetime
    last_eta_seconds: int | None = None
    triggered_at: datetime | None = None
    cancelled_at: datetime | None = None
    ended_at: datetime | None = None  # when it reached a terminal status

    @property
    def is_active(self) -> bool:
        return self.status is AlertStatus.ACTIVE

    def to_api(self) -> Alert:
        return Alert(
            id=self.id,
            route_id=self.route_id,
            route_name=self.route_name,
            stop_id=self.stop_id,
            stop_seq=self.stop_seq,
            stop_name=self.stop_name,
            ars_id=self.ars_id,
            minutes_before=self.minutes_before,
            status=self.status,
            created_at=iso_kst(self.created_at),
            expires_at=iso_kst(self.expires_at),
            triggered_at=iso_kst(self.triggered_at) if self.triggered_at else None,
            cancelled_at=iso_kst(self.cancelled_at) if self.cancelled_at else None,
            last_eta_seconds=self.last_eta_seconds,
            last_checked_at=iso_kst(self.last_checked_at),
        )


class AlertStore:
    def __init__(self) -> None:
        self._alerts: dict[str, AlertRecord] = {}

    def __len__(self) -> int:
        return len(self._alerts)

    def add(self, alert: AlertRecord) -> None:
        self._alerts[alert.id] = alert

    def get(self, alert_id: str) -> AlertRecord | None:
        return self._alerts.get(alert_id)

    def for_device(self, device_id: str) -> list[AlertRecord]:
        return [a for a in self._alerts.values() if a.device_id == device_id]

    def active(self) -> list[AlertRecord]:
        return [a for a in self._alerts.values() if a.is_active]

    def active_count(self, device_id: str) -> int:
        return sum(1 for a in self.for_device(device_id) if a.is_active)

    def find_active(self, device_id: str, route_id: str, stop_seq: int) -> AlertRecord | None:
        for a in self.for_device(device_id):
            if a.is_active and a.route_id == route_id and a.stop_seq == stop_seq:
                return a
        return None

    def purge(self, now: datetime, retention: timedelta) -> int:
        """Delete alerts that ended at least `retention` ago. Returns how many were removed."""
        stale = [
            a.id for a in self._alerts.values() if a.ended_at and a.ended_at + retention <= now
        ]
        for alert_id in stale:
            del self._alerts[alert_id]
        return len(stale)

    def trim_cancelled(self, device_id: str, keep: int) -> int:
        """Delete this device's oldest cancelled alerts beyond `keep`. Returns how many."""
        cancelled = sorted(
            (a for a in self.for_device(device_id) if a.status is AlertStatus.CANCELLED),
            key=lambda a: (a.cancelled_at or a.created_at, a.id),
            reverse=True,
        )
        for alert in cancelled[max(keep, 0) :]:
            del self._alerts[alert.id]
        return max(len(cancelled) - max(keep, 0), 0)

    def clear(self) -> None:
        self._alerts.clear()
