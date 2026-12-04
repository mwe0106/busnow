"""Static dummy network: stops, path and timing per route (02_데이터구조 §5-4 ~ §5-6).

Built once at startup. Nothing here depends on the time of day.
"""

import math
from bisect import bisect_right
from dataclasses import dataclass, field, replace

from app.schemas import LatLng, RouteSummary, Stop
from app.sources.dummy.catalog import (
    ARS_BASE,
    FIRST_NEW_STOP_NUMBER,
    MISSING_STOP_FIELDS_ROUTE,
    NAME_SUFFIXES,
    OPPOSITE_OFFSET,
    ROUTES,
    SHARED_STOPS,
    STOP_ALIASES,
    STOP_ID_BASE,
    Anchor,
    RouteSpec,
    Shape,
)

Point = tuple[float, float]  # (lat, lng)

# Equirectangular scale so "length along a segment" is not skewed by longitude degrees.
LNG_SCALE = math.cos(math.radians(37.55))


def _round(p: Point) -> Point:
    return (round(p[0], 6), round(p[1], 6))


def _lerp(a: Point, b: Point, t: float) -> Point:
    return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)


@dataclass(frozen=True)
class StopNode:
    seq: int
    number: int  # global stop number n; id = 991000000 + n
    name: str
    point: Point  # internal coordinate, used for path and buses even when not published
    publish_position: bool = True
    publish_ars: bool = True

    @property
    def stop_id(self) -> str:
        return str(STOP_ID_BASE + self.number)

    @property
    def ars_id(self) -> str:
        return str(ARS_BASE + self.number)


@dataclass
class RouteNetwork:
    spec: RouteSpec
    stops: list[StopNode] = field(default_factory=list)  # index = seq - 1
    segments: list[list[Point]] = field(default_factory=list)  # S_i at index i - 1
    segment_lengths: list[list[float]] = field(default_factory=list)  # cumulative, per segment
    dwell: list[int] = field(default_factory=list)  # d_i at index i - 1
    travel: list[int] = field(default_factory=list)  # t_i at index i - 1 (N - 1 entries)
    offsets: list[int] = field(default_factory=list)  # A_i - dep at index i - 1
    trip_seconds: int = 0  # T

    @property
    def stop_count(self) -> int:
        return len(self.stops)

    @property
    def turning_seq(self) -> int | None:
        if self.spec.shape is Shape.ROUND_TRIP:
            return (self.stop_count + 1) // 2
        return None

    def summary(self) -> RouteSummary:
        s = self.spec
        return RouteSummary(
            id=s.route_id,
            name=s.name,
            type=s.type,
            start_stop_name=s.start_stop_name,
            end_stop_name=s.end_stop_name,
            first_bus_time=s.first_bus_time,
            last_bus_time=s.last_bus_time,
            interval_min=s.interval_min,
        )

    def stop_at(self, seq: int) -> StopNode | None:
        return self.stops[seq - 1] if 1 <= seq <= self.stop_count else None

    def api_stops(self) -> list[Stop]:
        return [
            Stop(
                seq=node.seq,
                id=node.stop_id,
                ars_id=node.ars_id if node.publish_ars else None,
                name=node.name,
                position=LatLng(lat=node.point[0], lng=node.point[1])
                if node.publish_position
                else None,
                direction=self._direction(node.seq),
                is_turning_point=node.seq == self.turning_seq,
            )
            for node in self.stops
        ]

    def path_points(self) -> list[LatLng]:
        points: list[Point] = []
        for i, segment in enumerate(self.segments):
            points.extend(segment if i == 0 else segment[1:])
        if not points and self.stops:
            points = [self.stops[0].point]
        return [LatLng(lat=p[0], lng=p[1]) for p in points]

    def stop_index_at(self, elapsed: int) -> int:
        """Largest seq i with offsets[i] <= elapsed (elapsed within one trip)."""
        return bisect_right(self.offsets, elapsed)

    def point_on_segment(self, seq: int, fraction: float) -> Point:
        """Point at `fraction` of the length of S_seq (seq -> seq + 1)."""
        segment = self.segments[seq - 1]
        cumulative = self.segment_lengths[seq - 1]
        total = cumulative[-1]
        if total <= 0:
            return segment[0]
        target = min(max(fraction, 0.0), 1.0) * total
        j = max(bisect_right(cumulative, target) - 1, 0)
        if j >= len(segment) - 1:
            return segment[-1]
        span = cumulative[j + 1] - cumulative[j]
        t = (target - cumulative[j]) / span if span > 0 else 0.0
        return _round(_lerp(segment[j], segment[j + 1], t))

    def api_direction(self, seq: int) -> str | None:
        """Stop.direction of `seq`: where the route heads from there."""
        return self._direction(seq)

    def _direction(self, seq: int) -> str | None:
        s = self.spec
        if s.shape is Shape.CIRCULAR:
            later = [a for a in s.anchors if a.seq > seq]
            if not later:  # last stop = first stop; head for the anchor after seq 1
                later = [a for a in s.anchors if a.seq > 1]
            return later[0].name if later else None
        turning = self.turning_seq or 0
        return s.end_stop_name if seq < turning else s.start_stop_name


@dataclass(frozen=True)
class _Draft:
    name: str
    point: Point
    shared: int | None = None


def _outbound(spec: RouteSpec, last_seq: int) -> list[_Draft]:
    """Outbound seq 1..last_seq: anchors, linear interpolation in between, generated names."""
    anchors = sorted(spec.anchors, key=lambda a: a.seq)
    drafts: list[_Draft] = []
    used: dict[str, int] = {}
    for seq in range(1, last_seq + 1):
        anchor = next((a for a in anchors if a.seq == seq), None)
        if anchor is not None:
            drafts.append(_Draft(anchor.name, _round((anchor.lat, anchor.lng)), anchor.shared))
            continue
        before: Anchor = max((a for a in anchors if a.seq < seq), key=lambda a: a.seq)
        after: Anchor = min((a for a in anchors if a.seq > seq), key=lambda a: a.seq)
        t = (seq - before.seq) / (after.seq - before.seq)
        point = _round(_lerp((before.lat, before.lng), (after.lat, after.lng), t))
        base = f"{before.area}{NAME_SUFFIXES[(3 * seq + spec.r) % len(NAME_SUFFIXES)]}"
        used[base] = used.get(base, 0) + 1
        name = base if used[base] == 1 else f"{base}{used[base]}"
        drafts.append(_Draft(name, point))
    return drafts


def _drafts(spec: RouteSpec) -> list[_Draft]:
    n = spec.stop_count
    if spec.shape is Shape.CIRCULAR:
        return _outbound(spec, n)
    turning = (n + 1) // 2
    out = _outbound(spec, turning)
    overrides = dict(spec.return_shared)
    back: list[_Draft] = []
    for j in range(1, turning):
        seq = turning + j
        if seq in overrides:
            stop = SHARED_STOPS[overrides[seq]]
            back.append(_Draft(stop.name, (stop.lat, stop.lng), stop.number))
            continue
        twin = out[turning - j - 1]
        point = _round((twin.point[0] + OPPOSITE_OFFSET[0], twin.point[1] + OPPOSITE_OFFSET[1]))
        back.append(_Draft(twin.name, point))
    return out + back


def _segment(i: int, a: Point, b: Point) -> list[Point]:
    """S_i: stop i, c_i wobbling intermediate points, stop i + 1."""
    count = 2 + (i % 4)
    mids = []
    for j in range(1, count + 1):
        lat, lng = _lerp(a, b, j / (count + 1))
        mids.append(_round((lat + 0.00008 * (((i + j) % 3) - 1), lng)))
    return [a, *mids, b]


def _cumulative(points: list[Point]) -> list[float]:
    lengths = [0.0]
    for p, q in zip(points, points[1:], strict=False):
        lengths.append(lengths[-1] + math.hypot(q[0] - p[0], (q[1] - p[1]) * LNG_SCALE))
    return lengths


def _timing(network: RouteNetwork) -> None:
    r, n = network.spec.r, network.stop_count
    network.dwell = [15 + ((7 * i + 3 * r) % 16) for i in range(1, n + 1)]
    network.travel = [60 + ((13 * i + 5 * r) % 61) for i in range(1, n)]
    offsets = [0]
    for i in range(1, n):
        offsets.append(offsets[-1] + network.dwell[i - 1] + network.travel[i - 1])
    network.offsets = offsets
    network.trip_seconds = offsets[-1] + network.dwell[-1] if n else 0


def build_network() -> dict[str, RouteNetwork]:
    """All 13 routes keyed by route id. Stop numbers follow 02 §5-2 (shared 1..4, then r, seq).

    Aliases (02 §10-6-1) reuse an earlier route's stop but still consume their own number.
    """
    networks: dict[str, RouteNetwork] = {}
    built: dict[tuple[int, int], StopNode] = {}
    next_number = FIRST_NEW_STOP_NUMBER
    for spec in sorted(ROUTES, key=lambda s: s.r):
        network = RouteNetwork(spec=spec)
        first_number: int | None = None
        for seq, draft in enumerate(_drafts(spec) if spec.stop_count else [], start=1):
            if draft.shared is not None:
                number = draft.shared
            else:
                number = next_number
                next_number += 1
            if seq == 1:
                first_number = number
            if spec.shape is Shape.CIRCULAR and seq == spec.stop_count and first_number:
                number = first_number  # the loop closes on the very same stop
            missing = spec.r == MISSING_STOP_FIELDS_ROUTE
            node = StopNode(
                seq=seq,
                number=number,
                name=draft.name,
                point=draft.point,
                publish_ars=not (missing and seq % 9 == 0),
                publish_position=not (missing and seq % 11 == 0),
            )
            owner_key = STOP_ALIASES.get((spec.r, seq))
            if owner_key is not None:
                owner = built[owner_key]
                if owner.point != node.point:
                    # An alias must not move the stop: buses and paths would change (02 §10-6-6).
                    raise ValueError(f"alias {(spec.r, seq)} is not at its owner's coordinates")
                node = replace(owner, seq=seq)
            built[(spec.r, seq)] = node
            network.stops.append(node)
        for i in range(1, network.stop_count):
            segment = _segment(i, network.stops[i - 1].point, network.stops[i].point)
            network.segments.append(segment)
            network.segment_lengths.append(_cumulative(segment))
        _timing(network)
        networks[spec.route_id] = network
    return networks
