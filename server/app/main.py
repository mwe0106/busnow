"""App assembly: settings, clock, data source, services, middleware, routers, lifespan."""

import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI
from starlette.middleware.gzip import GZipMiddleware

from app.alerts.notifier import LogNotifier, Notifier
from app.alerts.service import AlertService, cancel_task
from app.alerts.store import AlertStore
from app.cache import TtlCache
from app.clock import Clock, ShiftedClock, SystemClock
from app.config import Mode, Settings, get_settings
from app.error_handlers import install_error_handlers
from app.log_safety import configure_app_logging, install_log_filters
from app.middleware import (
    BodySizeLimitMiddleware,
    DummyLatencyMiddleware,
    SecurityHeadersMiddleware,
    Sleep,
    StartupTimer,
    TimingMiddleware,
)
from app.routers import alerts, meta, routes, stops
from app.service import BusService
from app.sources.factory import build_source

GZIP_MINIMUM_BYTES = 1024
GZIP_COMPRESS_LEVEL = 6


def default_clock(settings: Settings) -> Clock:
    if settings.mode is Mode.DUMMY and settings.dummy_now is not None:
        return ShiftedClock(settings.dummy_now, frozen=settings.dummy_clock == "frozen")
    return SystemClock()


def create_app(
    settings: Settings | None = None,
    http: httpx.AsyncClient | None = None,
    *,
    clock: Clock | None = None,
    notifier: Notifier | None = None,
    alert_store: AlertStore | None = None,
    sleep: Sleep = asyncio.sleep,
) -> FastAPI:
    settings = settings or get_settings()
    clock = clock or default_clock(settings)
    store = alert_store if alert_store is not None else AlertStore()
    timer = StartupTimer()
    install_log_filters()
    configure_app_logging(settings.log_level)

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        install_log_filters()  # again, in case the server reconfigured logging
        configure_app_logging(settings.log_level)
        timer.reset()
        owned_http = None
        if settings.mode is not Mode.DUMMY and http is None:
            owned_http = httpx.AsyncClient()
        source = build_source(settings, clock, http or owned_http)
        cache = TtlCache(
            prune_above=settings.cache_max_entries, max_entries=settings.cache_max_entries
        )
        bus_service = BusService(settings, source, cache)
        app.state.bus_service = bus_service
        app.state.alert_service = AlertService(
            settings, store, bus_service, source, clock, notifier or LogNotifier()
        )
        loop = None
        if settings.alert_tick_s > 0:
            loop = asyncio.create_task(app.state.alert_service.run_forever(settings.alert_tick_s))
        try:
            yield
        finally:
            await cancel_task(loop)
            if owned_http is not None:
                await owned_http.aclose()

    app = FastAPI(
        title="BusNow API",
        version="0.2.0",
        summary="Seoul city bus routes, realtime positions, arrivals and arrival alerts",
        lifespan=lifespan,
        # No 307 to a Location built from the Host header: `/routes/` is a plain 404 (F-B03).
        redirect_slashes=False,
    )
    app.state.settings = settings
    app.state.clock = clock
    install_error_handlers(app)
    app.include_router(meta.router)
    app.include_router(routes.router)
    app.include_router(stops.router)
    app.include_router(alerts.router)

    # Added last = outermost (docs/04 §15-1). Innermost: gzip, so outer middleware only adds
    # headers to the final (compressed) response. The size limit runs before the body is read.
    app.add_middleware(
        GZipMiddleware, minimum_size=GZIP_MINIMUM_BYTES, compresslevel=GZIP_COMPRESS_LEVEL
    )
    if settings.mode is Mode.DUMMY and (settings.dummy_warmup_s or settings.dummy_delay_ms):
        app.add_middleware(
            DummyLatencyMiddleware,
            warmup_s=settings.dummy_warmup_s,
            delay_ms=settings.dummy_delay_ms,
            elapsed=timer,
            sleep=sleep,
        )
    app.add_middleware(BodySizeLimitMiddleware, max_bytes=settings.max_body_bytes)
    app.add_middleware(TimingMiddleware)  # times 413s too
    app.add_middleware(SecurityHeadersMiddleware)  # outermost: 413s get the header too
    return app


app = create_app()
