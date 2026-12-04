"""service_status for real data, from the timetable (02_데이터구조 §3-3, recommended rule)."""

from datetime import datetime, timedelta

from app.clock import to_kst
from app.schemas import ServiceStatus

GRACE_AFTER_LAST_BUS = timedelta(minutes=60)


def _minutes(hhmm: str | None) -> int | None:
    if not hhmm or len(hhmm) != 5 or hhmm[2] != ":":
        return None
    try:
        return int(hhmm[:2]) * 60 + int(hhmm[3:])
    except ValueError:
        return None


def timetable_status(
    now: datetime, first_bus_time: str | None, last_bus_time: str | None, has_buses: bool
) -> ServiceStatus:
    if has_buses:
        return ServiceStatus.RUNNING
    first, last = _minutes(first_bus_time), _minutes(last_bus_time)
    if first is None or last is None:
        return ServiceStatus.UNKNOWN
    now = to_kst(now)
    midnight = now.replace(hour=0, minute=0, second=0, microsecond=0)
    span = timedelta(minutes=(last - first) % (24 * 60))  # last < first runs past midnight
    for day in (midnight - timedelta(days=1), midnight):
        start = day + timedelta(minutes=first)
        if start <= now < start + span + GRACE_AFTER_LAST_BUS:
            return ServiceStatus.RUNNING
    return ServiceStatus.ENDED
