from typing import Annotated

from fastapi import APIRouter, Query
from pydantic import AfterValidator, BeforeValidator

from app.deps import BusServiceDep
from app.routers.common import UPSTREAM_502, UPSTREAM_503, VALIDATION, RouteId, StopId, errors
from app.schemas import RouteBuses, RouteDetail, RoutePath, RouteSummary, StopArrivals
from app.validation import SEARCH_QUERY_PATTERN, check_search_query, check_seq_text

router = APIRouter()

ROUTE_ERRORS = errors(
    _404="NOT_FOUND: route or stop not found",
    _422=VALIDATION,
    _502=UPSTREAM_502,
    _503=UPSTREAM_503,
)
SearchQuery = Annotated[
    str,
    Query(
        min_length=1,
        max_length=20,
        description=f"Route number, partial match. Trimmed, then must match {SEARCH_QUERY_PATTERN}",
    ),
    AfterValidator(check_search_query),
]


@router.get(
    "/routes",
    response_model=list[RouteSummary],
    responses=errors(_422=VALIDATION, _502=UPSTREAM_502, _503=UPSTREAM_503),
    tags=["routes"],
)
async def search_routes(svc: BusServiceDep, q: SearchQuery) -> list[RouteSummary]:
    return await svc.search_routes(q)


@router.get(
    "/routes/{route_id}", response_model=RouteDetail, responses=ROUTE_ERRORS, tags=["routes"]
)
async def route_detail(svc: BusServiceDep, route_id: RouteId) -> RouteDetail:
    return await svc.route_detail(route_id)


@router.get(
    "/routes/{route_id}/path", response_model=RoutePath, responses=ROUTE_ERRORS, tags=["routes"]
)
async def route_path(svc: BusServiceDep, route_id: RouteId) -> RoutePath:
    return await svc.route_path(route_id)


@router.get(
    "/routes/{route_id}/buses", response_model=RouteBuses, responses=ROUTE_ERRORS, tags=["realtime"]
)
async def route_buses(svc: BusServiceDep, route_id: RouteId) -> RouteBuses:
    return await svc.route_buses(route_id)


@router.get(
    "/routes/{route_id}/stops/{stop_id}/arrivals",
    response_model=StopArrivals,
    responses=ROUTE_ERRORS,
    tags=["realtime"],
)
async def stop_arrivals(
    svc: BusServiceDep,
    route_id: RouteId,
    stop_id: StopId,
    seq: Annotated[
        int,
        Query(ge=1, le=500, description="Stop seq on this route"),
        BeforeValidator(check_seq_text),
    ],
) -> StopArrivals:
    return await svc.stop_arrivals(route_id, stop_id, seq)
