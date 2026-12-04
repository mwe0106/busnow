"""FastAPI dependencies: hand the routers what create_app() put on app.state."""

from typing import Annotated

from fastapi import Depends, Request

from app.alerts.service import AlertService
from app.clock import Clock
from app.config import Settings
from app.service import BusService


def get_bus_service(request: Request) -> BusService:
    return request.app.state.bus_service


def get_alert_service(request: Request) -> AlertService:
    return request.app.state.alert_service


def get_settings_dep(request: Request) -> Settings:
    return request.app.state.settings


def get_clock(request: Request) -> Clock:
    return request.app.state.clock


BusServiceDep = Annotated[BusService, Depends(get_bus_service)]
AlertServiceDep = Annotated[AlertService, Depends(get_alert_service)]
SettingsDep = Annotated[Settings, Depends(get_settings_dep)]
ClockDep = Annotated[Clock, Depends(get_clock)]
