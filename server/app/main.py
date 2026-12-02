from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Annotated

import httpx
from fastapi import Depends, FastAPI, Path, Query, Request

from app.cache import TtlCache
from app.config import Settings, get_settings
from app.errors import ApiError, ErrorBody, api_error_handler
from app.schemas import (
    Health,
    RouteBuses,
    RouteDetail,
    RoutePath,
    RouteSummary,
    StopArrivals,
)
from app.seoulbus.client import SeoulBusClient
from app.service import BusService

ERRORS = {
    404: {"model": ErrorBody, "description": "Route or stop not found"},
    502: {"model": ErrorBody, "description": "UPSTREAM_AUTH or UPSTREAM_UNAVAILABLE"},
    503: {"model": ErrorBody, "description": "UPSTREAM_QUOTA or REPLAY_MISS"},
}

RouteId = Annotated[str, Path(pattern=r"^\d{1,12}$", description="busRouteId")]
StopId = Annotated[str, Path(pattern=r"^\d{1,12}$", description="stId")]


def create_app(settings: Settings | None = None, http: httpx.AsyncClient | None = None) -> FastAPI:
    settings = settings or get_settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        client_http = http or httpx.AsyncClient()
        client = SeoulBusClient(settings, client_http)
        app.state.client = client
        app.state.service = BusService(settings, client, TtlCache())
        try:
            yield
        finally:
            if http is None:
                await client_http.aclose()

    app = FastAPI(
        title="BusNow API",
        version="0.1.0",
        summary="Seoul city bus routes, realtime positions and arrivals for the BusNow app",
        lifespan=lifespan,
    )
    app.add_exception_handler(ApiError, api_error_handler)

    def service(request: Request) -> BusService:
        return request.app.state.service

    Service = Annotated[BusService, Depends(service)]

    @app.get("/health", response_model=Health, tags=["meta"])
    async def health(request: Request) -> Health:
        usage = request.app.state.client.usage.snapshot()
        return Health(
            status="ok",
            mode=settings.mode.value,
            usage_day=usage["day"],
            upstream_calls=usage["calls"],
            daily_quota_per_operation=settings.daily_quota_per_operation,
        )

    @app.get("/routes", response_model=list[RouteSummary], responses=ERRORS, tags=["routes"])
    async def search_routes(
        svc: Service, q: Annotated[str, Query(min_length=1, max_length=20)]
    ) -> list[RouteSummary]:
        return await svc.search_routes(q)

    @app.get("/routes/{route_id}", response_model=RouteDetail, responses=ERRORS, tags=["routes"])
    async def route_detail(svc: Service, route_id: RouteId) -> RouteDetail:
        return await svc.route_detail(route_id)

    @app.get("/routes/{route_id}/path", response_model=RoutePath, responses=ERRORS, tags=["routes"])
    async def route_path(svc: Service, route_id: RouteId) -> RoutePath:
        return await svc.route_path(route_id)

    @app.get(
        "/routes/{route_id}/buses", response_model=RouteBuses, responses=ERRORS, tags=["realtime"]
    )
    async def route_buses(svc: Service, route_id: RouteId) -> RouteBuses:
        return await svc.route_buses(route_id)

    @app.get(
        "/routes/{route_id}/stops/{stop_id}/arrivals",
        response_model=StopArrivals,
        responses=ERRORS,
        tags=["realtime"],
    )
    async def stop_arrivals(
        svc: Service,
        route_id: RouteId,
        stop_id: StopId,
        seq: Annotated[int, Query(ge=1, le=500, description="Stop seq on this route")],
    ) -> StopArrivals:
        return await svc.stop_arrivals(route_id, stop_id, seq)

    return app


app = create_app()
