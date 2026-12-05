"""Stop index of the dummy dataset: stop search and stop board rows (docs/02 §10-6).

Built once from the static network. Board rows use simulation.arrivals_at / service_status with the
same `e` as the per-route arrival endpoint, so both always agree (NFR-22).
"""

from dataclasses import dataclass, field

from app.errors import UpstreamQuota, UpstreamUnavailable
from app.schemas import (
    LatLng,
    ServiceStatus,
    StopBoardRow,
    StopBoardRowStatus,
    StopRouteRef,
    StopSummary,
)
from app.sources.dummy import simulation
from app.sources.dummy.catalog import (
    ARS_BASE,
    STANDALONE_STOPS,
    STOP_ID_BASE,
    VIRTUAL_STOPS,
    Rule,
    Shape,
)
from app.sources.dummy.network import RouteNetwork, StopNode
from app.stopboard import (
    DirectionCandidate,
    StopQueryKind,
    name_matches,
    representative_direction,
    route_refs,
)


@dataclass
class StopEntry:
    stop_id: str
    ars_id: str | None
    name: str
    position: LatLng | None
    calls: list[tuple[RouteNetwork, int]] = field(default_factory=list)  # (route, seq)
    virtual: list[tuple[RouteNetwork, int]] = field(default_factory=list)  # board-only rows

    @property
    def searchable(self) -> bool:
        """Hidden-route-only stops stay out of search; stops with no route at all are shown."""
        if not self.calls and not self.virtual:
            return True
        return any(n.spec.searchable for n, _ in self.calls)

    def summary(self) -> StopSummary:
        visible = [(n, seq) for n, seq in self.calls if n.spec.searchable]
        refs, count = route_refs(
            StopRouteRef(id=n.spec.route_id, name=n.spec.name, type=n.spec.type) for n, _ in visible
        )
        candidates = [
            DirectionCandidate(
                route_name=n.spec.name,
                route_id=n.spec.route_id,
                stop_seq=seq,
                next_stop_name=n.stops[seq].name if seq < n.stop_count else None,
            )
            for n, seq in (visible or self.calls)
        ]
        return StopSummary(
            id=self.stop_id,
            ars_id=self.ars_id,
            name=self.name,
            position=self.position,
            direction=representative_direction(candidates),
            routes=refs,
            route_count=count,
        )


def _entry(node: StopNode) -> StopEntry:
    return StopEntry(
        stop_id=node.stop_id,
        ars_id=node.ars_id if node.publish_ars else None,
        name=node.name,
        position=LatLng(lat=node.point[0], lng=node.point[1]) if node.publish_position else None,
    )


class StopIndex:
    def __init__(self, networks: dict[str, RouteNetwork]) -> None:
        self._entries: dict[str, StopEntry] = {}
        by_r = {n.spec.r: n for n in networks.values()}
        for network in sorted(networks.values(), key=lambda n: n.spec.r):
            for node in network.stops:
                if (
                    network.spec.shape is Shape.CIRCULAR
                    and node.seq == network.stop_count
                    and node.stop_id == network.stops[0].stop_id
                ):
                    continue  # loop start = loop end: one row, the boarding seq 1 (02 §10-4-2)
                entry = self._entries.setdefault(node.stop_id, _entry(node))
                entry.calls.append((network, node.seq))
        for stop in STANDALONE_STOPS:
            stop_id = str(STOP_ID_BASE + stop.number)
            self._entries[stop_id] = StopEntry(
                stop_id=stop_id,
                ars_id=str(ARS_BASE + stop.number),
                name=stop.name,
                position=LatLng(lat=stop.lat, lng=stop.lng),
            )
        for r, number, seq in VIRTUAL_STOPS:
            self._entries[str(STOP_ID_BASE + number)].virtual.append((by_r[r], seq))
        self._summaries = {sid: e.summary() for sid, e in self._entries.items()}

    def get(self, stop_id: str) -> StopEntry | None:
        return self._entries.get(stop_id)

    def summary(self, stop_id: str) -> StopSummary:
        return self._summaries[stop_id]

    def search(self, kind: StopQueryKind, norm: str) -> list[StopSummary]:
        found = []
        for stop_id, entry in self._entries.items():
            if not entry.searchable:
                continue
            if kind is StopQueryKind.ARS:
                hit = entry.ars_id == norm
            else:
                hit = name_matches(entry.name, norm)
            if hit:
                found.append(self._summaries[stop_id])
        return found

    def stop_ids(self) -> list[str]:
        return list(self._entries)


def board_rows(entry: StopEntry, e: int, *, flaky_failed: bool) -> list[StopBoardRow]:
    """Unsorted rows. `flaky_failed`: whether FLAKY routes fail in this 15-second slot."""
    rows = []
    for network, seq in entry.calls:
        if network.spec.rule is Rule.FLAKY and flaky_failed:
            rows.append(_error_row(network, seq, UpstreamUnavailable.code))
            continue
        first, second = simulation.arrivals_at(network, seq, e)
        rows.append(
            StopBoardRow(
                route=network.summary(),
                stop_seq=seq,
                direction=network.api_direction(seq),
                status=StopBoardRowStatus.OK,
                error_code=None,
                service_status=simulation.service_status(network, e),
                first=first,
                second=second,
            )
        )
    for network, seq in entry.virtual:
        code = (
            UpstreamQuota.code
            if network.spec.rule is Rule.ERROR_QUOTA
            else UpstreamUnavailable.code
        )
        rows.append(_error_row(network, seq, code, direction=False))
    return rows


def _error_row(
    network: RouteNetwork, seq: int, code: str, *, direction: bool = True
) -> StopBoardRow:
    return StopBoardRow(
        route=network.summary(),
        stop_seq=seq,
        direction=network.api_direction(seq) if direction else None,
        status=StopBoardRowStatus.ERROR,
        error_code=code,
        service_status=ServiceStatus.UNKNOWN,
        first=None,
        second=None,
    )
