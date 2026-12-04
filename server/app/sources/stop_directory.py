"""stId -> what the real source has learned about a stop (docs/02 §10-7-3, docs/04 §13-6).

The stop board needs arsId but the API keys stops by stId. Every response that carries both
(name search, getStationByUid, getStaionByRoute) is remembered here for a day.
"""

import time
from collections.abc import Callable
from dataclasses import dataclass, fields, replace

from app.schemas import LatLng, StopRouteRef


@dataclass(frozen=True)
class KnownStop:
    ars_id: str | None = None
    name: str | None = None
    position: LatLng | None = None
    direction: str | None = None
    routes: tuple[StopRouteRef, ...] | None = None
    route_count: int | None = None


class StopDirectory:
    def __init__(
        self,
        ttl_s: float,
        max_entries: int = 5000,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self._ttl_s = ttl_s
        self._max = max_entries
        self._clock = clock
        self._entries: dict[str, tuple[float, KnownStop]] = {}

    def get(self, stop_id: str) -> KnownStop | None:
        hit = self._entries.get(stop_id)
        if hit is None or hit[0] <= self._clock():
            return None
        return hit[1]

    def remember(self, stop_id: str, **values: object) -> None:
        """Merge non-None values into what is known about `stop_id`."""
        if not stop_id:
            return
        current = self.get(stop_id) or KnownStop()
        known = {f.name for f in fields(KnownStop)}
        update = {k: v for k, v in values.items() if k in known and v is not None}
        self._entries.pop(stop_id, None)  # re-insert: dict order = least recently written first
        self._entries[stop_id] = (self._clock() + self._ttl_s, replace(current, **update))
        if len(self._entries) > self._max:
            self._shrink()

    def _shrink(self) -> None:
        now = self._clock()
        for key in [k for k, (expires, _) in self._entries.items() if expires <= now]:
            del self._entries[key]
        while len(self._entries) > self._max:
            del self._entries[next(iter(self._entries))]

    def __len__(self) -> int:
        return len(self._entries)
