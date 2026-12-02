"""Injectable clock. The dummy data source, alert evaluation and /health share one instance."""

import time
from datetime import UTC, datetime, timedelta, timezone
from typing import Protocol

KST = timezone(timedelta(hours=9))


class Clock(Protocol):
    def now(self) -> datetime:
        """Current instant as an aware datetime in KST."""
        ...


def to_kst(value: datetime) -> datetime:
    """Aware -> KST; naive values are taken to be KST already."""
    if value.tzinfo is None:
        return value.replace(tzinfo=KST)
    return value.astimezone(KST)


def iso_kst(value: datetime) -> str:
    """ISO 8601 with seconds and a fixed +09:00 offset, e.g. 2026-12-03T08:10:00+09:00."""
    return to_kst(value).replace(microsecond=0).isoformat(timespec="seconds")


class SystemClock:
    def now(self) -> datetime:
        return datetime.now(UTC).astimezone(KST)


class ShiftedClock:
    """Starts at `start` and advances with real elapsed time (or stays put when frozen)."""

    def __init__(self, start: datetime, *, frozen: bool = False) -> None:
        self._start = to_kst(start)
        self._frozen = frozen
        self._origin = time.monotonic()

    def now(self) -> datetime:
        if self._frozen:
            return self._start
        return self._start + timedelta(seconds=time.monotonic() - self._origin)


class FixedClock:
    """Test clock: stays at one instant until moved explicitly."""

    def __init__(self, at: datetime) -> None:
        self._now = to_kst(at)

    def now(self) -> datetime:
        return self._now

    def set(self, at: datetime) -> None:
        self._now = to_kst(at)

    def advance(self, seconds: float) -> datetime:
        self._now += timedelta(seconds=seconds)
        return self._now
