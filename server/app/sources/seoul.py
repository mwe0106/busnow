"""Real data source: Seoul city bus open API through SeoulBusClient (live / record / replay)."""

from typing import Any

from app.cache import TtlCache
from app.clock import Clock, iso_kst
from app.config import Mode, Settings
from app.errors import ApiError, NotFound
from app.schemas import (
    RouteBuses,
    RouteDetail,
    RoutePath,
    RouteSummary,
    ServiceStatus,
    StopArrivals,
)
from app.seoulbus import normalize
from app.seoulbus.client import SeoulBusClient
from app.sources.status import timetable_status


class SeoulBusSource:
    def __init__(self, settings: Settings, client: SeoulBusClient, clock: Clock) -> None:
        self.mode = settings.mode
        self._settings = settings
        self._client = client
        self._clock = clock
        # Timetables for service_status. Separate from BusService's cache on purpose: the source
        # must not depend on the service layer.
        self._timetables = TtlCache()

    async def search_routes(self, query: str) -> list[RouteSummary]:
        items = await self._client.items("busRouteInfo/getBusRouteList", strSrch=query)
        return [normalize.route_summary(i) for i in items]

    async def route_detail(self, route_id: str) -> RouteDetail:
        info = await self._client.items("busRouteInfo/getRouteInfoItem", busRouteId=route_id)
        if not info:
            raise NotFound(f"route {route_id} not found")
        stations = await self._client.items(
            "busRouteInfo/getStaionsByRouteList", busRouteId=route_id
        )
        turning = normalize.text(info[0], "trnstnid")
        stops = sorted((normalize.stop(s, turning) for s in stations), key=lambda s: s.seq)
        return RouteDetail(route=normalize.route_summary(info[0]), stops=stops)

    async def route_path(self, route_id: str) -> RoutePath:
        items = await self._client.items("busRouteInfo/getRoutePathList", busRouteId=route_id)
        if not items:
            raise NotFound(f"no path for route {route_id}")
        ordered = sorted(items, key=lambda i: normalize.integer(i, "no") or 0)
        points = [p for p in (normalize.lat_lng(i) for i in ordered) if p is not None]
        return RoutePath(route_id=route_id, points=points)

    async def route_buses(self, route_id: str) -> RouteBuses:
        items = await self._client.items("buspos/getBusPosByRtidList", busRouteId=route_id)
        buses = sorted((normalize.bus(i) for i in items), key=lambda b: b.stop_seq)
        return RouteBuses(
            route_id=route_id,
            fetched_at=iso_kst(self._clock.now()),
            service_status=await self._status(route_id, has_buses=bool(buses)),
            buses=buses,
        )

    async def stop_arrivals(self, route_id: str, stop_id: str, seq: int) -> StopArrivals:
        items = await self._client.items(
            "arrive/getArrInfoByRouteList", stId=stop_id, busRouteId=route_id, ord=str(seq)
        )
        first, second = normalize.arrivals(items[0] if items else {})
        return StopArrivals(
            route_id=route_id,
            stop_id=stop_id,
            stop_seq=seq,
            fetched_at=iso_kst(self._clock.now()),
            service_status=await self._status(route_id, has_buses=first is not None),
            first=first,
            second=second,
        )

    def realtime_cache_slot(self) -> str:
        return ""

    def usage_snapshot(self) -> dict[str, Any]:
        return self._client.usage.snapshot()

    async def _status(self, route_id: str, *, has_buses: bool) -> ServiceStatus:
        if has_buses:
            return ServiceStatus.RUNNING

        async def load() -> RouteSummary | None:
            info = await self._client.items("busRouteInfo/getRouteInfoItem", busRouteId=route_id)
            return normalize.route_summary(info[0]) if info else None

        try:
            route = await self._timetables.get_or_load(
                f"timetable:{route_id}", self._settings.ttl_static_s, load
            )
        except ApiError:
            # The realtime answer is still useful without a timetable.
            return ServiceStatus.UNKNOWN
        if route is None:
            return ServiceStatus.UNKNOWN
        return timetable_status(
            self._clock.now(), route.first_bus_time, route.last_bus_time, has_buses=False
        )


def is_real_data_mode(mode: Mode) -> bool:
    return mode in (Mode.LIVE, Mode.RECORD, Mode.REPLAY)
