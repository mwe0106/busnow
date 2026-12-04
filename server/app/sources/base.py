"""The seam between use cases and where bus data comes from (02_데이터구조 §7-1)."""

from typing import Any, Protocol

from app.config import Mode
from app.schemas import (
    RouteBuses,
    RouteDetail,
    RoutePath,
    RouteSummary,
    StopArrivals,
    StopBoard,
    StopSummary,
)
from app.stopboard import StopQueryKind


class BusDataSource(Protocol):
    """Produces normalized contract objects. Implementations: DummySource, SeoulBusSource.

    Sources own `fetched_at` and `service_status`. They do not cache realtime data; BusService
    does. Errors are raised as app.errors.ApiError subclasses.
    """

    mode: Mode

    async def search_routes(self, query: str) -> list[RouteSummary]:
        """Partial name match. Unsorted; BusService orders and trims the list."""
        ...

    async def route_detail(self, route_id: str) -> RouteDetail:
        """Raises NotFound for an unknown route."""
        ...

    async def route_path(self, route_id: str) -> RoutePath: ...

    async def route_buses(self, route_id: str) -> RouteBuses: ...

    async def stop_arrivals(self, route_id: str, stop_id: str, seq: int) -> StopArrivals: ...

    async def search_stops(self, kind: StopQueryKind, norm: str) -> list[StopSummary]:
        """ARS: exact ars_id match. Name: spaceless name contains norm. Unsorted, untrimmed."""
        ...

    async def stop_board(self, stop_id: str, ars_hint: str | None) -> StopBoard:
        """Board with unsorted rows; one failing route is an error row, not an exception.

        Raises NotFound for an unknown stop and ApiError when the whole stop lookup fails.
        `ars_hint` is the app's 5-digit stop number hint (real data needs arsId).
        """
        ...

    def realtime_cache_slot(self) -> str:
        """Suffix for realtime cache keys ("" when plain TTL caching is enough)."""
        ...

    def usage_snapshot(self) -> dict[str, Any]:
        """{"day": "YYYY-MM-DD", "calls": {operation: count}} for /health."""
        ...
