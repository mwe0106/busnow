"""Shrink a route path without changing its shape (docs/04 §15-2).

Rounds coordinates to 6 decimals (~0.11 m), drops consecutive duplicates and simplifies with
Douglas-Peucker in metres. The first and last points are always kept.
"""

import math
from collections.abc import Sequence

from app.schemas import LatLng

COORD_DECIMALS = 6
EARTH_RADIUS_M = 6_371_008.8
_M_PER_DEG_LAT = math.pi * EARTH_RADIUS_M / 180

XY = tuple[float, float]


def round_points(points: Sequence[LatLng]) -> list[LatLng]:
    return [
        LatLng(lat=round(p.lat, COORD_DECIMALS), lng=round(p.lng, COORD_DECIMALS)) for p in points
    ]


def drop_consecutive_duplicates(points: Sequence[LatLng]) -> list[LatLng]:
    out: list[LatLng] = []
    for p in points:
        if not out or (p.lat, p.lng) != (out[-1].lat, out[-1].lng):
            out.append(p)
    return out


def _projector(points: Sequence[LatLng]) -> "_Projector":
    return _Projector(points[0].lat if points else 0.0)


class _Projector:
    """Equirectangular projection to metres around a reference latitude (fine for a city)."""

    def __init__(self, ref_lat: float) -> None:
        self._kx = _M_PER_DEG_LAT * math.cos(math.radians(ref_lat))

    def __call__(self, p: LatLng) -> XY:
        return (p.lng * self._kx, p.lat * _M_PER_DEG_LAT)


def _segment_distance(p: XY, a: XY, b: XY) -> float:
    """Distance from p to segment ab (to a when a == b)."""
    dx, dy = b[0] - a[0], b[1] - a[1]
    length_sq = dx * dx + dy * dy
    if length_sq == 0:
        return math.hypot(p[0] - a[0], p[1] - a[1])
    t = max(0.0, min(1.0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / length_sq))
    return math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy))


def simplify(points: Sequence[LatLng], tolerance_m: float) -> list[LatLng]:
    """Douglas-Peucker: every input point stays within `tolerance_m` of the result."""
    if len(points) <= 2 or tolerance_m <= 0:
        return list(points)
    project = _projector(points)
    xy = [project(p) for p in points]
    keep = [False] * len(points)
    keep[0] = keep[-1] = True
    stack = [(0, len(points) - 1)]
    while stack:
        first, last = stack.pop()
        worst, worst_index = -1.0, -1
        for i in range(first + 1, last):
            d = _segment_distance(xy[i], xy[first], xy[last])
            if d > worst:
                worst, worst_index = d, i
        if worst > tolerance_m:
            keep[worst_index] = True
            stack.append((first, worst_index))
            stack.append((worst_index, last))
    return [p for p, kept in zip(points, keep, strict=True) if kept]


def compact_path(points: Sequence[LatLng], tolerance_m: float = 1.0) -> list[LatLng]:
    return simplify(drop_consecutive_duplicates(round_points(points)), tolerance_m)


def max_deviation_m(original: Sequence[LatLng], simplified: Sequence[LatLng]) -> float:
    """Largest distance (m) from any `original` point to the `simplified` polyline."""
    if not original:
        return 0.0
    project = _projector(original)
    line = [project(p) for p in simplified]
    if len(line) == 1:
        line = line * 2
    return max(
        min(_segment_distance(project(p), a, b) for a, b in zip(line, line[1:], strict=False))
        for p in original
    )
