"""DummySource: the deterministic dummy dataset behind the BusDataSource interface."""

from typing import Any

from app.clock import Clock, iso_kst
from app.config import Mode
from app.errors import NotFound, UpstreamQuota, UpstreamUnavailable
from app.schemas import RouteBuses, RouteDetail, RoutePath, RouteSummary, StopArrivals
from app.sources.dummy import simulation
from app.sources.dummy.catalog import Rule
from app.sources.dummy.network import RouteNetwork, build_network

CACHE_SLOT_SECONDS = 15
FLAKY_SLOTS = 4  # E03 fails in the last of every 4 consecutive 15-second slots


class DummySource:
    mode = Mode.DUMMY

    def __init__(self, clock: Clock) -> None:
        self._clock = clock
        self._networks = build_network()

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
            raise NotFound(f"stop {stop_id} is not seq {seq} of route {route_id}")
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

    def realtime_cache_slot(self) -> str:
        return str(self._epoch() // CACHE_SLOT_SECONDS)

    def usage_snapshot(self) -> dict[str, Any]:
        return {"day": self._clock.now().strftime("%Y-%m-%d"), "calls": {}}

    # --- helpers ---

    def network(self, route_id: str) -> RouteNetwork | None:
        return self._networks.get(route_id)

    def _epoch(self) -> int:
        return int(self._clock.now().timestamp())

    def _route(self, route_id: str) -> RouteNetwork:
        network = self._networks.get(route_id)
        if network is None:
            raise NotFound(f"route {route_id} not found")
        if network.spec.rule is Rule.ERROR_UNAVAILABLE:
            raise UpstreamUnavailable(f"dummy route {route_id} simulates an upstream outage")
        if network.spec.rule is Rule.ERROR_QUOTA:
            raise UpstreamQuota(f"dummy route {route_id} simulates an exhausted daily quota")
        return network

    @staticmethod
    def _fail_if_flaky(network: RouteNetwork, e: int) -> None:
        if network.spec.rule is Rule.FLAKY and (e // CACHE_SLOT_SECONDS) % FLAKY_SLOTS == 3:
            raise UpstreamUnavailable(
                f"dummy route {network.spec.route_id} simulates an intermittent failure"
            )
