"""Stop search and stop arrival board (docs/02 §10-3). Validation and calls only."""

from typing import Annotated

from fastapi import APIRouter, Query
from pydantic import AfterValidator

from app.deps import BusServiceDep
from app.routers.common import UPSTREAM_502, UPSTREAM_503, VALIDATION, StopId, errors
from app.schemas import StopBoard, StopSummary
from app.validation import (
    ARS_ID_PATTERN,
    STOP_QUERY_PATTERN,
    STOP_QUERY_RAW_MAX,
    check_stop_query,
)

router = APIRouter(tags=["stops"])

StopQuery = Annotated[
    str,
    Query(
        min_length=1,
        max_length=STOP_QUERY_RAW_MAX,
        description=(
            "Stop name (partial match, spaces ignored, 2+ characters) or a 5-digit stop number "
            f"(exact match). Trimmed, then must match {STOP_QUERY_PATTERN}"
        ),
    ),
    AfterValidator(check_stop_query),
]
ArsHint = Annotated[
    str | None,
    Query(
        pattern=ARS_ID_PATTERN,
        description="Optional 5-digit stop number the app already knows. Helps real data mode "
        "find the stop; ignored in dummy mode",
    ),
]


@router.get(
    "/stops",
    response_model=list[StopSummary],
    responses=errors(_422=VALIDATION, _502=UPSTREAM_502, _503=UPSTREAM_503),
)
async def search_stops(svc: BusServiceDep, q: StopQuery) -> list[StopSummary]:
    return await svc.search_stops(q)


@router.get(
    "/stops/{stop_id}/arrivals",
    response_model=StopBoard,
    responses=errors(
        _404="NOT_FOUND: stop not found",
        _422=VALIDATION,
        _502=UPSTREAM_502 + " (whole stop, or every route at it, failed)",
        _503=UPSTREAM_503 + " (whole stop, or every route at it, failed)",
    ),
)
async def stop_board(svc: BusServiceDep, stop_id: StopId, ars_id: ArsHint = None) -> StopBoard:
    return await svc.stop_board(stop_id, ars_id)
