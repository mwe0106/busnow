"""Bus use cases: cache policy and ordering on top of any BusDataSource."""

from app.cache import TtlCache
from app.config import Settings
from app.schemas import RouteBuses, RouteDetail, RoutePath, RouteSummary, StopArrivals
from app.sources.base import BusDataSource

MAX_SEARCH_RESULTS = 50


class BusService:
    def __init__(self, settings: Settings, source: BusDataSource, cache: TtlCache) -> None:
        self._settings = settings
        self.source = source
        self._cache = cache

    async def search_routes(self, query: str) -> list[RouteSummary]:
        query = query.strip()
        folded = query.casefold()

        async def load() -> list[RouteSummary]:
            routes = await self.source.search_routes(query)
            # Exact number first ("472" before "4720"), then shorter names, then by name.
            ordered = sorted(
                routes, key=lambda r: (r.name.casefold() != folded, len(r.name), r.name)
            )
            return ordered[:MAX_SEARCH_RESULTS]

        return await self._cache.get_or_load(f"search:{query}", self._settings.ttl_static_s, load)

    async def route_detail(self, route_id: str) -> RouteDetail:
        return await self._cache.get_or_load(
            f"route:{route_id}",
            self._settings.ttl_static_s,
            lambda: self.source.route_detail(route_id),
        )

    async def route_path(self, route_id: str) -> RoutePath:
        return await self._cache.get_or_load(
            f"path:{route_id}",
            self._settings.ttl_static_s,
            lambda: self.source.route_path(route_id),
        )

    async def route_buses(self, route_id: str) -> RouteBuses:
        slot = self.source.realtime_cache_slot()
        return await self._cache.get_or_load(
            f"buses:{route_id}:{slot}",
            self._settings.ttl_realtime_s,
            lambda: self.source.route_buses(route_id),
        )

    async def stop_arrivals(self, route_id: str, stop_id: str, stop_seq: int) -> StopArrivals:
        slot = self.source.realtime_cache_slot()
        return await self._cache.get_or_load(
            f"arrivals:{route_id}:{stop_id}:{stop_seq}:{slot}",
            self._settings.ttl_realtime_s,
            lambda: self.source.stop_arrivals(route_id, stop_id, stop_seq),
        )
