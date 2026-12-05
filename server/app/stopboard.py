"""Stop search and stop board rules shared by every data source (docs/02 §10-3, §10-4).

Pure functions only. Sources produce unsorted candidates and rows; BusService applies these so the
dummy and the real source order and trim results the same way (upstream order is not trusted).
"""

import logging
import re
from collections import Counter
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from enum import StrEnum

from app.errors import (
    ApiError,
    InternalError,
    ReplayMiss,
    UpstreamAuth,
    UpstreamQuota,
    UpstreamUnavailable,
)
from app.schemas import StopBoard, StopBoardRow, StopBoardRowStatus, StopRouteRef, StopSummary

logger = logging.getLogger("busnow.stops")

MAX_STOP_RESULTS = 30
MAX_BOARD_ROWS = 80
MAX_ROUTE_REFS = 5

_CHUNKS = re.compile(r"[0-9]+|[^0-9]+")


class StopQueryKind(StrEnum):
    ARS = "ars"
    NAME = "name"


def classify_stop_query(trimmed: str) -> tuple[StopQueryKind, str]:
    """(kind, norm) for an already validated query: norm = the query without any spaces."""
    norm = trimmed.replace(" ", "")
    kind = StopQueryKind.ARS if norm.isascii() and norm.isdigit() else StopQueryKind.NAME
    return kind, norm


# --- natural route-number order (§10-4-3) -------------------------------------------------------


def natural_key(name: str) -> tuple:
    """05, 470, 472, 1711, 4712, 6001, 9401, E01, E03, N47, 강남01."""
    chunks = []
    for chunk in _CHUNKS.findall(name):
        if chunk[0].isascii() and chunk[0].isdigit():
            chunks.append((0, int(chunk), len(chunk)))  # digits before text; "5" before "05"
        else:
            chunks.append((1, chunk.casefold()))
    starts_with_digit = bool(name) and name[0].isascii() and name[0].isdigit()
    return (0 if starts_with_digit else 1, tuple(chunks), len(name))


def route_refs(refs: Iterable[StopRouteRef]) -> tuple[list[StopRouteRef], int]:
    """(first five in natural order, total) of distinct routes (§10-4-5)."""
    unique: dict[str, StopRouteRef] = {}
    for ref in refs:
        unique.setdefault(ref.id, ref)
    ordered = sorted(unique.values(), key=lambda r: (natural_key(r.name), r.id))
    return ordered[:MAX_ROUTE_REFS], len(ordered)


@dataclass(frozen=True)
class DirectionCandidate:
    route_name: str
    route_id: str
    stop_seq: int
    next_stop_name: str | None  # None at the route's last seq


def representative_direction(candidates: Sequence[DirectionCandidate]) -> str | None:
    """Most frequent next-stop name; ties go to the first row in route order (§10-4-1)."""
    ordered = sorted(candidates, key=lambda c: (natural_key(c.route_name), c.route_id, c.stop_seq))
    names = [c.next_stop_name for c in ordered if c.next_stop_name]
    if not names:
        return None
    counts = Counter(names)
    best = max(counts.values())
    return next(n for n in names if counts[n] == best)


# --- search order (§10-3-1) ---------------------------------------------------------------------


def stop_match_grade(name: str, norm: str) -> int:
    compact, needle = name.replace(" ", "").casefold(), norm.casefold()
    if compact == needle:
        return 0
    if compact.startswith(needle):
        return 1
    return 2


def name_matches(name: str, norm: str) -> bool:
    return norm.casefold() in name.replace(" ", "").casefold()


def sort_stop_results(stops: Iterable[StopSummary], norm: str) -> list[StopSummary]:
    def key(s: StopSummary) -> tuple:
        return (
            stop_match_grade(s.name, norm),
            s.name.replace(" ", ""),
            s.ars_id is None,
            s.ars_id or "",
            len(s.id),
            s.id,
        )

    return sorted(stops, key=key)[:MAX_STOP_RESULTS]


# --- board (§10-3-2 steps 4-5, §10-4-4) ---------------------------------------------------------

_ERRORS: dict[str, type[ApiError]] = {
    "UPSTREAM_QUOTA": UpstreamQuota,
    "UPSTREAM_AUTH": UpstreamAuth,
    "UPSTREAM_UNAVAILABLE": UpstreamUnavailable,
    "REPLAY_MISS": ReplayMiss,
    "INTERNAL": InternalError,
}
_PRIORITY = ("UPSTREAM_QUOTA", "UPSTREAM_AUTH", "UPSTREAM_UNAVAILABLE")


def row_group(row: StopBoardRow) -> int:
    if row.status is not StopBoardRowStatus.OK:
        return 2
    return 0 if row.first is not None else 1


def row_sort_key(row: StopBoardRow) -> tuple:
    return (row_group(row), natural_key(row.route.name), row.route.id, row.stop_seq)


def whole_board_error(rows: Sequence[StopBoardRow]) -> ApiError | None:
    """The error to answer with when there are rows and every one of them failed."""
    if not rows or any(r.status is StopBoardRowStatus.OK for r in rows):
        return None
    codes = [r.error_code or "UPSTREAM_UNAVAILABLE" for r in rows]
    code = next((c for c in _PRIORITY if c in codes), codes[0])
    return _ERRORS.get(code, UpstreamUnavailable)("every route at this stop failed")


def finalize_board(board: StopBoard) -> StopBoard:
    error = whole_board_error(board.rows)
    if error is not None:
        raise error
    rows = sorted(board.rows, key=row_sort_key)
    if len(rows) > MAX_BOARD_ROWS:
        logger.warning("stop board trimmed rows=%d stop_id=%s", len(rows), board.stop.id)
        rows = rows[:MAX_BOARD_ROWS]
    return board.model_copy(update={"rows": rows})


def error_row_code(exc: ApiError) -> str:
    return exc.code if exc.code in _ERRORS else "INTERNAL"
