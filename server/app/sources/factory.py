"""Pick the data source for BUSNOW_MODE."""

import httpx

from app.clock import Clock
from app.config import Mode, Settings
from app.seoulbus.client import SeoulBusClient
from app.sources.base import BusDataSource
from app.sources.dummy.source import DummySource
from app.sources.seoul import SeoulBusSource


def build_source(settings: Settings, clock: Clock, http: httpx.AsyncClient | None) -> BusDataSource:
    if settings.mode is Mode.DUMMY:
        return DummySource(clock)
    if http is None:
        raise ValueError("real data modes need an HTTP client")
    return SeoulBusSource(settings, SeoulBusClient(settings, http), clock)
