"""Real data source: Seoul city bus open API through SeoulBusClient (live / record / replay)."""

import logging
from typing import Any

from app.cache import TtlCache
from app.clock import Clock, iso_kst
from app.config import Settings
from app.errors import ApiError, NotFound, UpstreamUnavailable
from app.schemas import (
    RouteBuses,
    RouteDetail,
    RoutePath,
    RouteSummary,
    ServiceStatus,
    StopArrivals,
    StopBoard,
    StopBoardRow,
    StopBoardRowStatus,
    StopRouteRef,
    StopSummary,
)
from app.seoulbus import normalize
from app.seoulbus.client import CallPriority, SeoulBusClient
from app.sources.status import timetable_status
from app.sources.stop_directory import KnownStop, StopDirectory
from app.stopboard import (
    DirectionCandidate,
    StopQueryKind,
    representative_direction,
    route_refs,
)

logger = logging.getLogger("busnow.stops")

STATION_BY_NAME = "stationinfo/getStationByName"
STATION_BY_UID = "stationinfo/getStationByUid"


class SeoulBusSource:
    def __init__(self, settings: Settings, client: SeoulBusClient, clock: Clock) -> None:
        self.mode = settings.mode
        self._settings = settings
        self._client = client
        self._clock = clock
        # Timetables for service_status. Separate from BusService's cache on purpose: the source
        # must not depend on the service layer.
        self._timetables = TtlCache(
            prune_above=settings.cache_max_entries, max_entries=settings.cache_max_entries
        )
        # stId -> arsId and friends, for the stop board (02 §10-7-3).
        self._stops = StopDirectory(settings.ttl_static_s)

    async def search_routes(self, query: str) -> list[RouteSummary]:
        items = await self._client.items(
            "busRouteInfo/getBusRouteList", priority=CallPriority.SEARCH, strSrch=query
        )
        return [normalize.route_summary(i) for i in items]

    async def route_detail(self, route_id: str) -> RouteDetail:
        info = await self._client.items("busRouteInfo/getRouteInfo", busRouteId=route_id)
        if not info:
            raise NotFound("route not found")
        stations = await self._client.items("busRouteInfo/getStaionByRoute", busRouteId=route_id)
        turning = normalize.text(info[0], "trnstnid")
        stops = sorted((normalize.stop(s, turning) for s in stations), key=lambda s: s.seq)
        for stop in stops:
            self._stops.remember(
                stop.id, ars_id=_ars(stop.ars_id), name=stop.name or None, position=stop.position
            )
        return RouteDetail(route=normalize.route_summary(info[0]), stops=stops)

    async def route_path(self, route_id: str) -> RoutePath:
        items = await self._client.items("busRouteInfo/getRoutePath", busRouteId=route_id)
        if not items:
            raise NotFound("route path not found")
        ordered = sorted(items, key=lambda i: normalize.integer(i, "no") or 0)
        points = [p for p in (normalize.lat_lng(i) for i in ordered) if p is not None]
        return RoutePath(route_id=route_id, points=points)

    async def route_buses(self, route_id: str) -> RouteBuses:
        items = await self._client.items("buspos/getBusPosByRtid", busRouteId=route_id)
        buses = sorted((normalize.bus(i) for i in items), key=lambda b: b.stop_seq)
        return RouteBuses(
            route_id=route_id,
            fetched_at=iso_kst(self._clock.now()),
            service_status=await self._status(route_id, has_buses=bool(buses)),
            buses=buses,
        )

    async def stop_arrivals(self, route_id: str, stop_id: str, seq: int) -> StopArrivals:
        items = await self._client.items(
            "arrive/getArrInfoByRoute", stId=stop_id, busRouteId=route_id, ord=str(seq)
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

    # --- stops ---

    async def search_stops(self, kind: StopQueryKind, norm: str) -> list[StopSummary]:
        if kind is StopQueryKind.ARS:
            items = await self._station_by_uid(norm, CallPriority.SEARCH)
            by_stop = {
                stop_id: rows
                for stop_id, rows in _group_by_stop(items).items()
                if normalize.ars_id(rows[0]) == norm
            }
            return [self._board_summary(stop_id, rows) for stop_id, rows in by_stop.items()]

        items = await self._client.items(STATION_BY_NAME, priority=CallPriority.SEARCH, stSrch=norm)
        found = []
        for item in items:
            stop_id = normalize.text(item, "stId")
            name = normalize.text(item, "stNm")
            if stop_id is None or name is None:
                continue
            ars, position = normalize.ars_id(item), normalize.lat_lng(item, "tmX", "tmY")
            self._stops.remember(stop_id, ars_id=ars, name=name, position=position)
            known = self._stops.get(stop_id) or KnownStop()
            found.append(
                StopSummary(
                    id=stop_id,
                    ars_id=ars,
                    name=name,
                    position=position,
                    direction=known.direction,
                    routes=list(known.routes) if known.routes is not None else None,
                    route_count=known.route_count if known.routes is not None else None,
                )
            )
        return found

    async def stop_board(self, stop_id: str, ars_hint: str | None) -> StopBoard:
        known = self._stops.get(stop_id)
        if known is not None and known.ars_id is None and ars_hint is None:
            # No stop number, so no stop-wide arrival lookup (02 §10-7-3, assumption B15).
            raise UpstreamUnavailable("stop has no stop number for a stop-wide lookup")
        ars = (known.ars_id if known else None) or ars_hint
        if ars is None:
            raise NotFound("stop not found")
        if known is None:
            owners = self._stops.ars_owners(ars)
            if owners is not None and stop_id not in owners:
                # The hint was looked up recently and names other stops (docs/04 §14-3).
                raise NotFound("stop not found")
        items = await self._station_by_uid(ars, CallPriority.NORMAL)
        groups = _group_by_stop(items)
        rows_raw = groups.get(stop_id, [])
        # Learn every stop in the answer, not only the one asked for (a wrong hint then names
        # them all, and those stops later resolve without a hint).
        for other_id, other_rows in groups.items():
            if other_id != stop_id:
                self._board_summary(other_id, other_rows)
        now = iso_kst(self._clock.now())
        if not rows_raw:
            known = self._stops.get(stop_id)
            if items or known is None or known.name is None:
                raise NotFound("stop not found")  # unknown stop, or the hint names another stop
            return StopBoard(stop=self._known_summary(stop_id, known), fetched_at=now, rows=[])
        rows = [row for row in map(self._board_row, rows_raw) if row is not None]
        if not rows:
            raise UpstreamUnavailable("stop board rows had no route id or stop seq")
        return StopBoard(stop=self._board_summary(stop_id, rows_raw), fetched_at=now, rows=rows)

    async def _station_by_uid(self, ars: str, priority: CallPriority) -> list[dict[str, Any]]:
        """getStationByUid, remembering which stops own `ars` (docs/04 §14-3)."""
        items = await self._client.items(STATION_BY_UID, priority=priority, arsId=ars)
        owners = frozenset(_group_by_stop(items))
        ttl = self._settings.ttl_static_s if owners else self._settings.ttl_negative_s
        self._stops.remember_ars_owners(ars, owners, ttl)
        return items

    def _board_row(self, item: dict[str, Any]) -> StopBoardRow | None:
        ref, seq = normalize.stop_route_ref(item), normalize.stop_seq(item)
        if ref is None or seq is None:
            logger.warning("dropped stop board row without route id or stop seq")
            return None
        known_route = self._timetables.peek(f"timetable:{ref.id}")
        route = normalize.board_route_summary(item, known_route)
        first, second = normalize.arrivals(item)
        if first is not None:
            status = ServiceStatus.RUNNING
        elif "운행종료" in (normalize.text(item, "arrmsg1") or ""):
            status = ServiceStatus.ENDED
        else:
            status = timetable_status(
                self._clock.now(), route.first_bus_time, route.last_bus_time, has_buses=False
            )
        return StopBoardRow(
            route=route,
            stop_seq=seq,
            direction=normalize.text(item, "adirection"),
            status=StopBoardRowStatus.OK,
            error_code=None,
            service_status=status,
            first=first,
            second=second,
        )

    def _board_summary(self, stop_id: str, rows: list[dict[str, Any]]) -> StopSummary:
        """StopSummary from getStationByUid rows of one stop; remembered for later searches."""
        head = rows[0]
        refs: list[StopRouteRef] = []
        candidates = []
        for item in rows:
            ref, seq = normalize.stop_route_ref(item), normalize.stop_seq(item)
            if ref is None or seq is None:
                continue  # the same rows the board drops
            refs.append(ref)
            candidates.append(
                DirectionCandidate(
                    route_name=ref.name,
                    route_id=ref.id,
                    stop_seq=seq,
                    next_stop_name=normalize.text(item, "nxtStn"),
                )
            )
        shown, count = route_refs(refs)
        summary = StopSummary(
            id=stop_id,
            ars_id=normalize.ars_id(head),
            name=normalize.text(head, "stNm") or "",
            position=normalize.lat_lng(head),
            direction=representative_direction(candidates),
            routes=shown,
            route_count=count,
        )
        self._stops.remember(
            stop_id,
            ars_id=summary.ars_id,
            name=summary.name or None,
            position=summary.position,
            direction=summary.direction,
            routes=tuple(shown),
            route_count=count,
        )
        return summary

    @staticmethod
    def _known_summary(stop_id: str, known: KnownStop) -> StopSummary:
        return StopSummary(
            id=stop_id,
            ars_id=known.ars_id,
            name=known.name or "",
            position=known.position,
            direction=known.direction,
            routes=[],
            route_count=0,
        )

    def realtime_cache_slot(self) -> str:
        return ""

    def usage_snapshot(self) -> dict[str, Any]:
        return self._client.usage.snapshot()

    async def _status(self, route_id: str, *, has_buses: bool) -> ServiceStatus:
        if has_buses:
            return ServiceStatus.RUNNING

        async def load() -> RouteSummary | None:
            info = await self._client.items("busRouteInfo/getRouteInfo", busRouteId=route_id)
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


def _group_by_stop(items: list[dict[str, Any]]) -> dict[str, list[dict[str, Any]]]:
    """getStationByUid rows by stId, in upstream order; rows without stId are skipped."""
    groups: dict[str, list[dict[str, Any]]] = {}
    for item in items:
        stop_id = normalize.text(item, "stId")
        if stop_id:
            groups.setdefault(stop_id, []).append(item)
    return groups


def _ars(value: str | None) -> str | None:
    return normalize.ars_id({"arsId": value}) if value else None
