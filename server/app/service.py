"""Bus use cases: cache policy and ordering on top of any BusDataSource.

Not-found answers and empty search results are cached for `ttl_negative_s` (docs/04 §14-2), except
the stop board's not-found, which depends on the hint and is handled by the source (§14-3).
"""

from app.cache import TtlCache
from app.config import Settings
from app.path_compact import compact_path
from app.schemas import (
    RouteBuses,
    RouteDetail,
    RoutePath,
    RouteSummary,
    StopArrivals,
    StopBoard,
    StopSummary,
)
from app.sources.base import BusDataSource
from app.stopboard import classify_stop_query, finalize_board, sort_stop_results

MAX_SEARCH_RESULTS = 50


class BusService:
    def __init__(self, settings: Settings, source: BusDataSource, cache: TtlCache) -> None:
        self._settings = settings
        self.source = source
        self._cache = cache
        self._negative_ttl = settings.ttl_negative_s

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

        return await self._cache.get_or_load(
            f"search:{query}", self._settings.ttl_static_s, load, empty_ttl_s=self._negative_ttl
        )

    async def route_detail(self, route_id: str) -> RouteDetail:
        return await self._cache.get_or_load(
            f"route:{route_id}",
            self._settings.ttl_static_s,
            lambda: self.source.route_detail(route_id),
            negative_ttl_s=self._negative_ttl,
        )

    async def route_path(self, route_id: str) -> RoutePath:
        """Rounded, de-duplicated and simplified once per cache fill (docs/04 §15-2)."""

        async def load() -> RoutePath:
            path = await self.source.route_path(route_id)
            points = compact_path(path.points, self._settings.path_simplify_m)
            return RoutePath(route_id=path.route_id, points=points)

        return await self._cache.get_or_load(
            f"path:{route_id}", self._settings.ttl_static_s, load, negative_ttl_s=self._negative_ttl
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
            negative_ttl_s=self._negative_ttl,
        )

    # --- stops (docs/02 §10-3) ---

    async def search_stops(self, query: str) -> list[StopSummary]:
        kind, norm = classify_stop_query(query.strip())

        async def load() -> list[StopSummary]:
            return sort_stop_results(await self.source.search_stops(kind, norm), norm)

        return await self._cache.get_or_load(
            f"stops:q:{kind}:{norm.casefold()}",
            self._settings.ttl_static_s,
            load,
            empty_ttl_s=self._negative_ttl,
        )

    async def stop_board(self, stop_id: str, ars_hint: str | None = None) -> StopBoard:
        """One shared computation (one upstream call) per stop per realtime slot (NFR-19).

        The hint is not part of the key: it only locates the same stop. For the same reason a
        not-found is not cached here (a wrong hint must not hide the stop from a right one).
        """
        slot = self.source.realtime_cache_slot()

        async def load() -> StopBoard:
            return finalize_board(await self.source.stop_board(stop_id, ars_hint))

        return await self._cache.get_or_load(
            f"stops:board:{stop_id}:{slot}", self._settings.ttl_realtime_s, load
        )
