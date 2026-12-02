"""Response models. These are the app<->server contract (exported to contract/openapi.json)."""

from enum import StrEnum

from pydantic import BaseModel, Field


class RouteType(StrEnum):
    AIRPORT = "airport"
    VILLAGE = "village"
    TRUNK = "trunk"  # 간선
    BRANCH = "branch"  # 지선
    CIRCULAR = "circular"  # 순환
    EXPRESS = "express"  # 광역
    INCHEON = "incheon"
    GYEONGGI = "gyeonggi"
    OTHER = "other"


class Congestion(StrEnum):
    UNKNOWN = "unknown"
    RELAXED = "relaxed"  # 여유
    NORMAL = "normal"  # 보통
    CROWDED = "crowded"  # 혼잡
    VERY_CROWDED = "very_crowded"  # 매우혼잡


class LatLng(BaseModel):
    lat: float
    lng: float


class RouteSummary(BaseModel):
    id: str = Field(description="Upstream busRouteId")
    name: str = Field(description="Route number shown to riders, e.g. 472")
    type: RouteType
    start_stop_name: str
    end_stop_name: str
    first_bus_time: str | None = Field(None, description="HH:MM (KST)")
    last_bus_time: str | None = Field(None, description="HH:MM (KST)")
    interval_min: int | None = Field(None, description="Headway in minutes")


class Stop(BaseModel):
    seq: int = Field(description="1-based order along the route")
    id: str = Field(description="Upstream station id (stId)")
    ars_id: str | None = Field(None, description="5-digit stop number printed at the stop")
    name: str
    position: LatLng | None
    direction: str | None = Field(None, description="Heading label, e.g. 'toward X'")
    is_turning_point: bool = False


class RouteDetail(BaseModel):
    route: RouteSummary
    stops: list[Stop]


class RoutePath(BaseModel):
    route_id: str
    points: list[LatLng]


class Bus(BaseModel):
    vehicle_id: str
    plate_no: str | None
    stop_seq: int = Field(description="Seq of the stop the bus last passed or is at")
    at_stop: bool = Field(description="True when the bus is stopped at stop_seq")
    position: LatLng | None
    low_floor: bool
    congestion: Congestion
    is_last_bus: bool


class RouteBuses(BaseModel):
    route_id: str
    fetched_at: str = Field(description="ISO 8601, when the server fetched this from upstream")
    buses: list[Bus]


class Arrival(BaseModel):
    message: str = Field(description="Upstream text, e.g. '3분12초후[2번째 전]'")
    eta_seconds: int | None
    stops_away: int | None
    plate_no: str | None
    is_last_bus: bool


class StopArrivals(BaseModel):
    route_id: str
    stop_id: str
    stop_seq: int
    fetched_at: str
    first: Arrival | None
    second: Arrival | None


class Health(BaseModel):
    status: str
    mode: str
    usage_day: str
    upstream_calls: dict[str, int]
    daily_quota_per_operation: int
