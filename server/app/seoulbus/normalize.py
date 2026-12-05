"""Map raw ws.bus.go.kr items onto app schemas.

Upstream values are all strings, sometimes empty, and some field names carry typos (`congetion`).
Every accessor here is defensive: a missing or malformed field becomes None, never an exception,
so one odd item cannot take down a whole route.
"""

import re
from typing import Any

from app.schemas import (
    Arrival,
    Bus,
    Congestion,
    LatLng,
    RouteSummary,
    RouteType,
    Stop,
    StopRouteRef,
)

Item = dict[str, Any]

ROUTE_TYPES = {
    "1": RouteType.AIRPORT,
    "2": RouteType.VILLAGE,
    "3": RouteType.TRUNK,
    "4": RouteType.BRANCH,
    "5": RouteType.CIRCULAR,
    "6": RouteType.EXPRESS,
    "7": RouteType.INCHEON,
    "8": RouteType.GYEONGGI,
}

CONGESTION = {
    "3": Congestion.RELAXED,
    "4": Congestion.NORMAL,
    "5": Congestion.CROWDED,
    "6": Congestion.VERY_CROWDED,
}

NIGHT_ROUTE_NAME = re.compile(r"^N\d+")
ARS_ID = re.compile(r"^[0-9]{5}$")
MAX_STOP_SEQ = 500
ETA_PATTERN = re.compile(r"(?:(\d+)분)?\s*(?:(\d+)초)?\s*후")
STOPS_AWAY_PATTERN = re.compile(r"\[(\d+)번째 전\]")


def text(item: Item, *keys: str) -> str | None:
    for key in keys:
        value = item.get(key)
        if value is not None and str(value).strip() != "":
            return str(value).strip()
    return None


def integer(item: Item, *keys: str) -> int | None:
    value = text(item, *keys)
    try:
        return int(float(value)) if value is not None else None
    except ValueError:
        return None


def flag(item: Item, *keys: str) -> bool:
    return text(item, *keys) in {"1", "Y", "y", "true"}


def lat_lng(item: Item, x_key: str = "gpsX", y_key: str = "gpsY") -> LatLng | None:
    try:
        lng, lat = float(item[x_key]), float(item[y_key])
    except (KeyError, TypeError, ValueError):
        return None
    # Seoul is roughly lat 37.4-37.7, lng 126.7-127.2. Zero or swapped values are bad data.
    if not (33 < lat < 39 and 124 < lng < 132):
        return None
    return LatLng(lat=lat, lng=lng)


def clock(value: str | None) -> str | None:
    """'20261202043000' or '0430' or '04:30' -> '04:30'."""
    if not value:
        return None
    digits = re.sub(r"\D", "", value)
    if len(digits) >= 12:
        digits = digits[8:12]
    if len(digits) < 4:
        return None
    return f"{digits[:2]}:{digits[2:4]}"


def route_type(code: str | None, name: str) -> RouteType:
    # Upstream has no code for night buses; their names are N + digits (N13, N47 ...).
    if NIGHT_ROUTE_NAME.match(name):
        return RouteType.NIGHT
    return ROUTE_TYPES.get(code or "", RouteType.OTHER)


def route_summary(item: Item) -> RouteSummary:
    name = text(item, "busRouteNm", "busRouteAbrv") or ""
    return RouteSummary(
        id=text(item, "busRouteId") or "",
        name=name,
        type=route_type(text(item, "routeType"), name),
        start_stop_name=text(item, "stStationNm") or "",
        end_stop_name=text(item, "edStationNm") or "",
        first_bus_time=clock(text(item, "firstBusTm")),
        last_bus_time=clock(text(item, "lastBusTm")),
        interval_min=integer(item, "term"),
    )


def stop(item: Item, turning_stop_id: str | None = None) -> Stop:
    stop_id = text(item, "station", "stId") or ""
    return Stop(
        seq=integer(item, "seq") or 0,
        id=stop_id,
        ars_id=text(item, "arsId"),
        name=text(item, "stationNm", "stNm") or "",
        position=lat_lng(item),
        direction=text(item, "direction"),
        # Real getStaionByRoute marks the turning stop with transYn=Y; getRouteInfo has no trnstnid.
        is_turning_point=flag(item, "transYn")
        or (turning_stop_id is not None and stop_id == turning_stop_id),
    )


def bus(item: Item) -> Bus:
    return Bus(
        vehicle_id=text(item, "vehId") or "",
        plate_no=text(item, "plainNo"),
        stop_seq=integer(item, "sectOrd") or 0,
        at_stop=flag(item, "stopFlag"),
        position=lat_lng(item),
        low_floor=text(item, "busType") == "1",
        congestion=CONGESTION.get(text(item, "congetion", "congestion") or "", Congestion.UNKNOWN),
        is_last_bus=flag(item, "islastyn", "isLastYn"),
    )


def arrival(item: Item, n: int) -> Arrival | None:
    """n = 1 for the first approaching bus, 2 for the second.

    No message, or a message without a usable eta ("운행종료", "출발대기"), means no arrival.
    """
    message = text(item, f"arrmsg{n}")
    if message is None:
        return None
    # No such bus: upstream fills vehId with "0" and leaves the plate blank (eta "0").
    if text(item, f"vehId{n}") == "0":
        return None
    eta = integer(item, f"exps{n}", f"traTime{n}")
    if eta is None:
        eta = eta_from_message(message)
    if eta is None:
        return None
    stops_away = STOPS_AWAY_PATTERN.search(message)
    # reride_Num carries congestion only when rerdie_Div is "4" (upstream spelling).
    # getArrInfoByRoute spells them reride_Num/rerdie_Div, getStationByUid rerideNum/rerdieDiv.
    congestion = (
        CONGESTION.get(text(item, f"reride_Num{n}", f"rerideNum{n}") or "", Congestion.UNKNOWN)
        if text(item, f"rerdie_Div{n}", f"rerdieDiv{n}") == "4"
        else Congestion.UNKNOWN
    )
    return Arrival(
        message=message,
        eta_seconds=max(eta, 0),
        stops_away=int(stops_away.group(1)) if stops_away else None,
        plate_no=text(item, f"plainNo{n}"),
        is_last_bus=flag(item, f"isLast{n}"),
        vehicle_id=text(item, f"vehId{n}") if text(item, f"vehId{n}") != "0" else None,
        congestion=congestion,
        low_floor=text(item, f"busType{n}") == "1",
    )


def arrivals(item: Item) -> tuple[Arrival | None, Arrival | None]:
    """(first, second), with second pulled forward when first has no usable eta."""
    found = [a for a in (arrival(item, 1), arrival(item, 2)) if a is not None]
    found += [None, None]
    return found[0], found[1]


def eta_from_message(message: str) -> int | None:
    if "곧 도착" in message:
        return 0
    match = ETA_PATTERN.search(message)
    if not match or not any(match.groups()):
        return None
    minutes, seconds = (int(g) if g else 0 for g in match.groups())
    return minutes * 60 + seconds


# --- stops (stationinfo/*, docs/04 §13-6) -------------------------------------------------------


def ars_id(item: Item) -> str | None:
    """5-digit stop number, or None for blanks, "0", "-" and other placeholders."""
    value = text(item, "arsId")
    return value if value is not None and ARS_ID.fullmatch(value) else None


def stop_route_ref(item: Item) -> StopRouteRef | None:
    """Route of a getStationByUid row; None without a route id."""
    route_id = text(item, "busRouteId")
    if route_id is None:
        return None
    name = text(item, "rtNm", "busRouteAbrv", "busRouteNm") or ""
    return StopRouteRef(id=route_id, name=name, type=route_type(text(item, "routeType"), name))


def stop_seq(item: Item) -> int | None:
    seq = integer(item, "staOrd")
    return seq if seq is not None and 1 <= seq <= MAX_STOP_SEQ else None


def board_route_summary(item: Item, known: RouteSummary | None) -> RouteSummary:
    """Route summary of a getStationByUid row. Terminal names only come from `known`."""
    ref = stop_route_ref(item)
    return RouteSummary(
        id=ref.id if ref else "",
        name=ref.name if ref else "",
        type=ref.type if ref else RouteType.OTHER,
        start_stop_name=known.start_stop_name if known else "",
        end_stop_name=known.end_stop_name if known else "",
        first_bus_time=clock(text(item, "firstTm")),
        last_bus_time=clock(text(item, "lastTm")),
        interval_min=integer(item, "term"),
    )
