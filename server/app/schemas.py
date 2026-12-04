"""Request and response models. These are the app<->server contract (contract/openapi.json)."""

from enum import StrEnum

from pydantic import BaseModel, ConfigDict, Field, StrictInt

from app.validation import NUMERIC_ID_PATTERN, UUID_V4_PATTERN


class ApiModel(BaseModel):
    """Response base: every field is always sent, so mark them all required in the schema."""

    model_config = ConfigDict(json_schema_serialization_defaults_required=True)


class RouteType(StrEnum):
    AIRPORT = "airport"
    VILLAGE = "village"
    TRUNK = "trunk"  # 간선
    BRANCH = "branch"  # 지선
    CIRCULAR = "circular"  # 순환
    EXPRESS = "express"  # 광역
    NIGHT = "night"  # 심야 (N buses)
    INCHEON = "incheon"
    GYEONGGI = "gyeonggi"
    OTHER = "other"


class Congestion(StrEnum):
    UNKNOWN = "unknown"
    RELAXED = "relaxed"  # 여유
    NORMAL = "normal"  # 보통
    CROWDED = "crowded"  # 혼잡
    VERY_CROWDED = "very_crowded"  # 매우혼잡


class ServiceStatus(StrEnum):
    RUNNING = "running"
    ENDED = "ended"  # finished for the day, not started yet, or suspended
    UNKNOWN = "unknown"


class AlertStatus(StrEnum):
    ACTIVE = "active"
    TRIGGERED = "triggered"
    EXPIRED = "expired"
    CANCELLED = "cancelled"


class LatLng(ApiModel):
    lat: float
    lng: float


class RouteSummary(ApiModel):
    id: str = Field(description="Upstream busRouteId")
    name: str = Field(description="Route number shown to riders, e.g. 472")
    type: RouteType
    start_stop_name: str
    end_stop_name: str
    first_bus_time: str | None = Field(None, description="HH:MM (KST)")
    last_bus_time: str | None = Field(
        None, description="HH:MM (KST). Earlier than first_bus_time means the next day"
    )
    interval_min: int | None = Field(None, description="Headway in minutes")


class Stop(ApiModel):
    seq: int = Field(description="1-based order along the route")
    id: str = Field(description="Upstream station id (stId)")
    ars_id: str | None = Field(None, description="5-digit stop number printed at the stop")
    name: str
    position: LatLng | None
    direction: str | None = Field(
        None, description="Name of the place the bus heads toward from this stop"
    )
    is_turning_point: bool = False


class RouteDetail(ApiModel):
    route: RouteSummary
    stops: list[Stop]


class RoutePath(ApiModel):
    route_id: str
    points: list[LatLng]


class Bus(ApiModel):
    vehicle_id: str
    plate_no: str | None
    stop_seq: int = Field(description="Seq of the stop the bus last passed or is at")
    at_stop: bool = Field(description="True when the bus is stopped at stop_seq")
    position: LatLng | None
    low_floor: bool
    congestion: Congestion
    is_last_bus: bool


class RouteBuses(ApiModel):
    route_id: str
    fetched_at: str = Field(description="ISO 8601, when the server produced this data")
    service_status: ServiceStatus = ServiceStatus.UNKNOWN
    buses: list[Bus]


class Arrival(ApiModel):
    message: str = Field(
        description="Upstream Korean text, e.g. '3분12초후[2번째 전]'. Compatibility only, "
        "do not display"
    )
    eta_seconds: int | None
    stops_away: int | None
    plate_no: str | None
    is_last_bus: bool
    vehicle_id: str | None = Field(None, description="Matches Bus.vehicle_id when known")
    congestion: Congestion = Congestion.UNKNOWN
    low_floor: bool = False


class StopArrivals(ApiModel):
    route_id: str
    stop_id: str
    stop_seq: int
    fetched_at: str
    service_status: ServiceStatus = ServiceStatus.UNKNOWN
    first: Arrival | None
    second: Arrival | None = Field(description="Always null when first is null")


class Health(ApiModel):
    status: str
    mode: str = Field(description="live | record | replay | dummy")
    usage_day: str
    upstream_calls: dict[str, int]
    daily_quota_per_operation: int
    server_time: str = Field(description="Server clock (the injected clock in dummy mode)")


class AlertCreate(BaseModel):
    """Request body of POST /alerts. Unknown fields are rejected; integers must be JSON ints."""

    model_config = ConfigDict(extra="forbid")

    device_id: str = Field(pattern=UUID_V4_PATTERN, description="Random UUID v4 per install")
    route_id: str = Field(pattern=NUMERIC_ID_PATTERN)
    stop_id: str = Field(pattern=NUMERIC_ID_PATTERN)
    stop_seq: StrictInt = Field(ge=1, le=500)
    minutes_before: StrictInt = Field(ge=1, le=30)


class Alert(ApiModel):
    id: str = Field(description="UUID v4")
    route_id: str
    route_name: str
    stop_id: str
    stop_seq: int
    stop_name: str
    ars_id: str | None
    minutes_before: int
    status: AlertStatus
    created_at: str
    expires_at: str
    triggered_at: str | None
    cancelled_at: str | None
    last_eta_seconds: int | None = Field(
        description="First bus eta at the last evaluation (at registration in the POST response)"
    )
    last_checked_at: str


class AlertList(ApiModel):
    device_id_hint: str = Field(description="First 8 characters of the device id")
    fetched_at: str
    alerts: list[Alert]


# --- stop search and stop arrival board (docs/02 §10, added 2026-12-04) -------------------------


class StopBoardRowStatus(StrEnum):
    OK = "ok"
    ERROR = "error"  # this route alone failed upstream; error_code says why


class StopRouteRef(ApiModel):
    id: str = Field(description="Route id")
    name: str = Field(description="Route number")
    type: RouteType


class StopSummary(ApiModel):
    id: str = Field(description="Stop id (stId), same value as Stop.id")
    ars_id: str | None = Field(description="5-digit stop number printed at the stop")
    name: str = Field(description="Stop name (Korean original)")
    position: LatLng | None
    direction: str | None = Field(
        description="Representative direction: name of the next stop. The app adds 'toward'"
    )
    routes: list[StopRouteRef] | None = Field(
        description="Up to 5 routes serving the stop, natural order. null when unknown"
    )
    route_count: int | None = Field(
        description="Total number of routes serving the stop. null when routes is null"
    )


class StopBoardRow(ApiModel):
    route: RouteSummary
    stop_seq: int = Field(description="Seq of this stop on the route (deep link, alert stop_seq)")
    direction: str | None = Field(description="Where the route heads from here (Stop.direction)")
    status: StopBoardRowStatus
    error_code: str | None = Field(description="Upstream error code when status is error")
    service_status: ServiceStatus = Field(description="unknown on error rows")
    first: Arrival | None
    second: Arrival | None = Field(description="Always null when first is null")


class StopBoard(ApiModel):
    stop: StopSummary = Field(description="routes and route_count are always filled here")
    fetched_at: str = Field(description="ISO 8601, when the server produced this data")
    rows: list[StopBoardRow] = Field(
        description="Fixed order: running, then no arrivals, then errors; each by route number"
    )
