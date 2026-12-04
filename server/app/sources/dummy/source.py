"""DummySource: the deterministic dummy dataset behind the BusDataSource interface."""

from typing import Any

from app.clock import Clock, iso_kst
from app.config import Mode
from app.errors import NotFound, UpstreamQuota, UpstreamUnavailable
from app.schemas import (
    RouteBuses,
    RouteDetail,
    RoutePath,
    RouteSummary,
    StopArrivals,
    StopBoard,
    StopSummary,
)
from app.sources.dummy import simulation
from app.sources.dummy.catalog import FAILING_STOP_QUOTA, FAILING_STOP_UNAVAILABLE, Rule
from app.sources.dummy.network import RouteNetwork, build_network
from app.sources.dummy.stops import StopIndex, board_rows
from app.stopboard import StopQueryKind

CACHE_SLOT_SECONDS = 15
FLAKY_SLOTS = 4  # E03 fails in the last of every 4 consecutive 15-second slots


class DummySource:
    mode = Mode.DUMMY

    def __init__(self, clock: Clock) -> None:
        self._clock = clock
        self._networks = build_network()
        self._stops = StopIndex(self._networks)

    # --- BusDataSource ---

    async def search_routes(self, query: str) -> list[RouteSummary]:
        needle = query.casefold()
        return [
            n.summary()
            for n in self._networks.values()
            if n.spec.searchable and needle in n.spec.name.casefold()
        ]

    async def route_detail(self, route_id: str) -> RouteDetail:
        network = self._route(route_id)
        return RouteDetail(route=network.summary(), stops=network.api_stops())

    async def route_path(self, route_id: str) -> RoutePath:
        network = self._route(route_id)
        return RoutePath(route_id=route_id, points=network.path_points())

    async def route_buses(self, route_id: str) -> RouteBuses:
        network = self._route(route_id)
        e = self._epoch()
        self._fail_if_flaky(network, e)
        return RouteBuses(
            route_id=route_id,
            fetched_at=iso_kst(self._clock.now()),
            service_status=simulation.service_status(network, e),
            buses=simulation.buses_at(network, e),
        )

    async def stop_arrivals(self, route_id: str, stop_id: str, seq: int) -> StopArrivals:
        network = self._route(route_id)
        stop = network.stop_at(seq)
        if stop is None or stop.stop_id != stop_id:
            raise NotFound("stop not found on route")
        e = self._epoch()
        self._fail_if_flaky(network, e)
        first, second = simulation.arrivals_at(network, seq, e)
        return StopArrivals(
            route_id=route_id,
            stop_id=stop_id,
            stop_seq=seq,
            fetched_at=iso_kst(self._clock.now()),
            service_status=simulation.service_status(network, e),
            first=first,
            second=second,
        )

    async def search_stops(self, kind: StopQueryKind, norm: str) -> list[StopSummary]:
        return self._stops.search(kind, norm)

    async def stop_board(self, stop_id: str, ars_hint: str | None) -> StopBoard:
        # ars_hint only helps the real source find the stop; the dummy index knows every stop.
        if stop_id == FAILING_STOP_UNAVAILABLE:
            raise UpstreamUnavailable("dummy stop simulates an upstream outage")
        if stop_id == FAILING_STOP_QUOTA:
            raise UpstreamQuota("dummy stop simulates an exhausted daily quota")
        entry = self._stops.get(stop_id)
        if entry is None:
            raise NotFound("stop not found")
        e = self._epoch()
        return StopBoard(
            stop=self._stops.summary(stop_id),
            fetched_at=iso_kst(self._clock.now()),
            rows=board_rows(entry, e, flaky_failed=self._flaky_slot(e)),
        )

    def realtime_cache_slot(self) -> str:
        return str(self._epoch() // CACHE_SLOT_SECONDS)

    def usage_snapshot(self) -> dict[str, Any]:
        return {"day": self._clock.now().strftime("%Y-%m-%d"), "calls": {}}

    # --- helpers ---

    def network(self, route_id: str) -> RouteNetwork | None:
        return self._networks.get(route_id)

    @property
    def stop_index(self) -> StopIndex:
        return self._stops

    def _epoch(self) -> int:
        return int(self._clock.now().timestamp())

    def _route(self, route_id: str) -> RouteNetwork:
        network = self._networks.get(route_id)
        if network is None:
            raise NotFound("route not found")
        if network.spec.rule is Rule.ERROR_UNAVAILABLE:
            raise UpstreamUnavailable("dummy route simulates an upstream outage")
        if network.spec.rule is Rule.ERROR_QUOTA:
            raise UpstreamQuota("dummy route simulates an exhausted daily quota")
        return network

    @staticmethod
    def _flaky_slot(e: int) -> bool:
        return (e // CACHE_SLOT_SECONDS) % FLAKY_SLOTS == 3

    def _fail_if_flaky(self, network: RouteNetwork, e: int) -> None:
        if network.spec.rule is Rule.FLAKY and self._flaky_slot(e):
            raise UpstreamUnavailable("dummy route simulates an intermittent failure")
