"""Use cases: cache policy + upstream calls + normalization, one method per endpoint."""

from datetime import UTC, datetime, timedelta, timezone

from app.cache import TtlCache
from app.config import Settings
from app.errors import NotFound
from app.schemas import (
    RouteBuses,
    RouteDetail,
    RoutePath,
    RouteSummary,
    StopArrivals,
)
from app.seoulbus import normalize
from app.seoulbus.client import SeoulBusClient

KST_TZ = timezone(timedelta(hours=9))


def now_kst() -> str:
    return datetime.now(UTC).astimezone(KST_TZ).isoformat(timespec="seconds")


class BusService:
    def __init__(self, settings: Settings, client: SeoulBusClient, cache: TtlCache) -> None:
        self._settings = settings
        self._client = client
        self._cache = cache

    async def search_routes(self, query: str) -> list[RouteSummary]:
        query = query.strip()

        async def load() -> list[RouteSummary]:
            items = await self._client.items("busRouteInfo/getBusRouteList", strSrch=query)
            routes = [normalize.route_summary(i) for i in items]
            # Exact number first ("472" before "4720"), then shorter names, then by name.
            return sorted(routes, key=lambda r: (r.name != query, len(r.name), r.name))

        return await self._cache.get_or_load(f"search:{query}", self._settings.ttl_static_s, load)

    async def route_detail(self, route_id: str) -> RouteDetail:
        async def load() -> RouteDetail:
            info = await self._client.items("busRouteInfo/getRouteInfoItem", busRouteId=route_id)
            if not info:
                raise NotFound(f"route {route_id} not found")
            stations = await self._client.items(
                "busRouteInfo/getStaionsByRouteList", busRouteId=route_id
            )
            turning = normalize.text(info[0], "trnstnid")
            stops = sorted((normalize.stop(s, turning) for s in stations), key=lambda s: s.seq)
            return RouteDetail(route=normalize.route_summary(info[0]), stops=stops)

        return await self._cache.get_or_load(f"route:{route_id}", self._settings.ttl_static_s, load)

    async def route_path(self, route_id: str) -> RoutePath:
        async def load() -> RoutePath:
            items = await self._client.items("busRouteInfo/getRoutePathList", busRouteId=route_id)
            if not items:
                raise NotFound(f"no path for route {route_id}")
            ordered = sorted(items, key=lambda i: normalize.integer(i, "no") or 0)
            points = [p for p in (normalize.lat_lng(i) for i in ordered) if p is not None]
            return RoutePath(route_id=route_id, points=points)

        return await self._cache.get_or_load(f"path:{route_id}", self._settings.ttl_static_s, load)

    async def route_buses(self, route_id: str) -> RouteBuses:
        async def load() -> RouteBuses:
            items = await self._client.items("buspos/getBusPosByRtidList", busRouteId=route_id)
            buses = sorted((normalize.bus(i) for i in items), key=lambda b: b.stop_seq)
            return RouteBuses(route_id=route_id, fetched_at=now_kst(), buses=buses)

        return await self._cache.get_or_load(
            f"buses:{route_id}", self._settings.ttl_realtime_s, load
        )

    async def stop_arrivals(self, route_id: str, stop_id: str, stop_seq: int) -> StopArrivals:
        async def load() -> StopArrivals:
            items = await self._client.items(
                "arrive/getArrInfoByRouteList",
                stId=stop_id,
                busRouteId=route_id,
                ord=str(stop_seq),
            )
            item = items[0] if items else {}
            return StopArrivals(
                route_id=route_id,
                stop_id=stop_id,
                stop_seq=stop_seq,
                fetched_at=now_kst(),
                first=normalize.arrival(item, 1),
                second=normalize.arrival(item, 2),
            )

        return await self._cache.get_or_load(
            f"arrivals:{route_id}:{stop_id}:{stop_seq}", self._settings.ttl_realtime_s, load
        )
