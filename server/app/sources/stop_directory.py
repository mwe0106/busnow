"""stId -> what the real source has learned about a stop (docs/02 §10-7-3, docs/04 §13-6).

The stop board needs arsId but the API keys stops by stId. Every response that carries both
(name search, getStationByUid, getStaionByRoute) is remembered here for a day.

It also remembers which stops each stop number (arsId) belongs to, as getStationByUid answered,
so a hint that names another stop is turned away without an upstream call (docs/04 §14-3).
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
        self._ars_owners: dict[str, tuple[float, frozenset[str]]] = {}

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

    def ars_owners(self, ars_id: str) -> frozenset[str] | None:
        """Stop ids that getStationByUid listed for `ars_id`, or None if not asked recently."""
        hit = self._ars_owners.get(ars_id)
        if hit is None or hit[0] <= self._clock():
            return None
        return hit[1]

    def remember_ars_owners(self, ars_id: str, stop_ids: frozenset[str], ttl_s: float) -> None:
        if not ars_id:
            return
        self._ars_owners.pop(ars_id, None)
        self._ars_owners[ars_id] = (self._clock() + ttl_s, stop_ids)
        if len(self._ars_owners) > self._max:
            self._shrink_map(self._ars_owners)

    def _shrink(self) -> None:
        self._shrink_map(self._entries)

    def _shrink_map(self, entries: dict[str, tuple[float, object]]) -> None:
        now = self._clock()
        for key in [k for k, (expires, _) in entries.items() if expires <= now]:
            del entries[key]
        while len(entries) > self._max:
            del entries[next(iter(entries))]

    def __len__(self) -> int:
        return len(self._entries)
