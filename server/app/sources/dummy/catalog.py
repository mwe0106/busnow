"""Constant tables of the dummy dataset (02_데이터구조 §5-2 ~ §5-4). No logic here.

All ids, ARS numbers and plates are fake. Stop names and coordinates approximate real places in
Seoul (allowed for the tourist scenarios); nothing here identifies a real person or vehicle.
"""

from dataclasses import dataclass
from enum import StrEnum

from app.schemas import RouteType

ROUTE_ID_BASE = 990_000_000
STOP_ID_BASE = 991_000_000
ARS_BASE = 90_000
FIRST_NEW_STOP_NUMBER = 5  # 1..4 are the shared stops

# Return-direction stops sit across the road from their outbound twin.
OPPOSITE_OFFSET = (0.000200, 0.000200)

NAME_SUFFIXES = (
    "입구",
    "사거리",
    "주민센터",
    "시장",
    "초등학교",
    "우체국",
    "아파트",
    "공원",
    "삼거리",
    "파출소",
    "도서관",
    "교회",
)


class Rule(StrEnum):
    NORMAL = "normal"
    LAST_BUS_DEMO = "last_bus_demo"  # one bus, always the last one, loops forever
    SUSPENDED = "suspended"  # never runs
    FLAKY = "flaky"  # realtime endpoints fail in 1 of every 4 15-second slots
    ERROR_UNAVAILABLE = "error_unavailable"  # every route endpoint -> 502
    ERROR_QUOTA = "error_quota"  # every route endpoint -> 503


class Shape(StrEnum):
    ROUND_TRIP = "round_trip"  # N = 2m - 1, turning point at seq m
    CIRCULAR = "circular"  # last seq is the same stop as seq 1


@dataclass(frozen=True)
class SharedStop:
    number: int
    name: str
    lat: float
    lng: float
    area: str  # area name for interpolated stops that follow it (assumption B1)


SHARED_STOPS: dict[int, SharedStop] = {
    s.number: s
    for s in (
        SharedStop(1, "서울역버스환승센터", 37.554300, 126.972700, "남대문로"),
        SharedStop(2, "명동입구", 37.562600, 126.983500, "명동"),
        SharedStop(3, "광화문", 37.571400, 126.976600, "세종로"),
        SharedStop(4, "동대문역사문화공원", 37.565200, 127.007900, "을지로"),
    )
}


@dataclass(frozen=True)
class Anchor:
    """A named outbound stop at a fixed seq. `shared` points at SHARED_STOPS instead."""

    seq: int
    name: str = ""
    lat: float = 0.0
    lng: float = 0.0
    area: str = ""
    shared: int | None = None


def shared(seq: int, number: int, area: str | None = None) -> Anchor:
    stop = SHARED_STOPS[number]
    return Anchor(seq, stop.name, stop.lat, stop.lng, area or stop.area, shared=number)


@dataclass(frozen=True)
class RouteSpec:
    r: int  # route number in the formulas
    name: str
    type: RouteType
    start_stop_name: str
    end_stop_name: str
    stop_count: int
    shape: Shape | None
    first_bus_time: str | None
    last_bus_time: str | None
    interval_min: int | None  # shown to the app
    rule: Rule
    headway_min: int | None = None  # used by the simulation
    internal_last_bus_time: str | None = None  # when the shown last time is null
    searchable: bool = True
    anchors: tuple[Anchor, ...] = ()
    # Return-direction seqs that use a shared stop instead of the opposite-side twin.
    return_shared: tuple[tuple[int, int], ...] = ()

    @property
    def route_id(self) -> str:
        return str(ROUTE_ID_BASE + self.r)


ROUTES: tuple[RouteSpec, ...] = (
    RouteSpec(
        1,
        "472",
        RouteType.TRUNK,
        "개포동차고지",
        "신촌역",
        41,
        Shape.ROUND_TRIP,
        "04:10",
        "23:20",
        10,
        Rule.NORMAL,
        headway_min=10,
        anchors=(
            Anchor(1, "개포동차고지", 37.478700, 127.057100, "개포동"),
            Anchor(5, "선릉역", 37.504500, 127.049000, "선릉"),
            Anchor(9, "강남역", 37.497900, 127.027600, "강남"),
            Anchor(12, "신사역", 37.516300, 127.020100, "신사동"),
            Anchor(15, "한남동", 37.534100, 127.007000, "한남동"),
            Anchor(18, "공덕역", 37.544300, 126.951600, "공덕동"),
            Anchor(21, "신촌역", 37.555200, 126.936900, "신촌"),
        ),
    ),
    RouteSpec(
        2,
        "470",
        RouteType.TRUNK,
        "상암차고지",
        "경복궁",
        125,
        Shape.ROUND_TRIP,
        "04:00",
        "23:00",
        30,
        Rule.NORMAL,
        headway_min=30,
        anchors=(
            Anchor(1, "상암차고지", 37.577900, 126.891600, "상암동"),
            Anchor(8, "디지털미디어시티역", 37.577000, 126.900700, "수색"),
            Anchor(20, "신촌역", 37.555200, 126.936900, "연희동"),
            Anchor(32, "서대문역", 37.565800, 126.966600, "서대문"),
            shared(42, 1, "남대문로"),
            Anchor(52, "시청", 37.565700, 126.976900, "정동"),
            Anchor(58, "광화문북측", 37.571600, 126.976900, "세종로"),
            Anchor(63, "경복궁", 37.576000, 126.973500, "사직동"),
        ),
        return_shared=((68, 3),),
    ),
    RouteSpec(
        3,
        "4712",
        RouteType.BRANCH,
        "개포주공아파트",
        "논현역",
        33,
        Shape.ROUND_TRIP,
        "04:30",
        "23:30",
        10,
        Rule.NORMAL,
        headway_min=10,
        anchors=(
            Anchor(1, "개포주공아파트", 37.480000, 127.060000, "개포동"),
            Anchor(6, "양재역", 37.484400, 127.034500, "양재동"),
            Anchor(11, "강남역", 37.498500, 127.028000, "역삼동"),
            Anchor(17, "논현역", 37.511000, 127.021500, "논현동"),
        ),
    ),
    RouteSpec(
        4,
        "7147",
        RouteType.BRANCH,
        "노원역",
        "수락산역",
        29,
        Shape.ROUND_TRIP,
        "05:00",
        "23:40",
        15,
        Rule.LAST_BUS_DEMO,
        headway_min=15,
        anchors=(
            Anchor(1, "노원역", 37.655500, 127.061400, "상계동"),
            Anchor(6, "상계역", 37.660800, 127.073500, "상계동"),
            Anchor(10, "당고개역", 37.670200, 127.079400, "당고개"),
            Anchor(15, "수락산역", 37.678000, 127.055300, "수락산"),
        ),
    ),
    RouteSpec(
        5,
        "05",
        RouteType.CIRCULAR,
        "서울역버스환승센터",
        "서울역버스환승센터",
        24,
        Shape.CIRCULAR,
        "05:30",
        "23:00",
        8,
        Rule.NORMAL,
        headway_min=8,
        anchors=(
            shared(1, 1),
            Anchor(4, "남대문시장", 37.559100, 126.977500, "남창동"),
            shared(7, 2),
            Anchor(10, "남산서울타워", 37.551200, 126.988200, "남산"),
            shared(14, 4),
            Anchor(17, "종로5가", 37.570900, 127.001800, "종로"),
            Anchor(20, "종로3가", 37.571100, 126.991700, "인사동"),
            shared(22, 3),
            shared(24, 1),
        ),
    ),
    RouteSpec(
        6,
        "9401",
        RouteType.EXPRESS,
        "잠실광역환승센터",
        "서울역버스환승센터",
        21,
        Shape.ROUND_TRIP,
        "05:00",
        "22:30",
        8,
        Rule.NORMAL,
        headway_min=8,
        anchors=(
            Anchor(1, "잠실광역환승센터", 37.513300, 127.100100, "잠실"),
            Anchor(4, "삼성역", 37.508800, 127.063100, "삼성동"),
            Anchor(6, "선릉역", 37.504500, 127.049000, "대치동"),
            Anchor(8, "강남역", 37.497900, 127.027600, "서초동"),
            shared(11, 1, "한강대로"),
        ),
    ),
    RouteSpec(
        7,
        "강남01",
        RouteType.VILLAGE,
        "역삼역",
        "개나리아파트",
        9,
        Shape.ROUND_TRIP,
        "06:00",
        None,
        None,
        Rule.NORMAL,
        headway_min=5,
        internal_last_bus_time="23:00",
        anchors=(
            Anchor(1, "역삼역", 37.500700, 127.036500, "역삼동"),
            Anchor(3, "역삼초등학교", 37.499000, 127.042000, "역삼동"),
            Anchor(5, "개나리아파트", 37.503000, 127.045000, "역삼동"),
        ),
    ),
    RouteSpec(
        8,
        "6001",
        RouteType.AIRPORT,
        "김포공항",
        "동대문역사문화공원",
        21,
        Shape.ROUND_TRIP,
        "04:50",
        "22:40",
        10,
        Rule.NORMAL,
        headway_min=10,
        anchors=(
            Anchor(1, "김포공항", 37.562600, 126.801000, "공항동"),
            Anchor(3, "마곡역", 37.560200, 126.825400, "마곡동"),
            Anchor(5, "당산역", 37.534900, 126.902400, "당산동"),
            Anchor(7, "여의도환승센터", 37.521600, 126.924300, "여의도"),
            shared(9, 1),
            shared(10, 2),
            shared(11, 4),
        ),
    ),
    RouteSpec(
        9,
        "N47",
        RouteType.NIGHT,
        "수유역",
        "종로3가역",
        41,
        Shape.ROUND_TRIP,
        "23:30",
        "03:50",
        20,
        Rule.NORMAL,
        headway_min=20,
        anchors=(
            Anchor(1, "수유역", 37.638000, 127.025700, "수유동"),
            Anchor(6, "미아사거리역", 37.613100, 127.030000, "미아동"),
            Anchor(11, "성신여대입구역", 37.592700, 127.016500, "돈암동"),
            Anchor(16, "혜화역", 37.582200, 127.001900, "혜화동"),
            Anchor(21, "종로3가역", 37.571100, 126.991700, "종로"),
        ),
    ),
    RouteSpec(
        10,
        "1711",
        RouteType.BRANCH,
        "은평차고지",
        "종로3가",  # was 홍제역 before the stop search round (02 §10-6-1)
        25,
        Shape.ROUND_TRIP,
        "05:30",
        "22:30",
        12,
        Rule.SUSPENDED,
        headway_min=12,
        anchors=(
            Anchor(1, "은평차고지", 37.617600, 126.922700, "진관동"),
            Anchor(5, "불광역", 37.610500, 126.929700, "불광동"),
            Anchor(9, "녹번역", 37.600900, 126.935600, "녹번동"),
            Anchor(11, "홍제역", 37.589000, 126.943700, "홍제동"),
            Anchor(13, "종로3가", 37.571100, 126.991700, "종로"),  # alias of 05 seq 20
        ),
    ),
    RouteSpec(
        11,
        "E01",
        RouteType.OTHER,
        "",
        "",
        0,
        None,
        None,
        None,
        None,
        Rule.ERROR_UNAVAILABLE,
        searchable=False,
    ),
    RouteSpec(
        12,
        "E02",
        RouteType.OTHER,
        "",
        "",
        0,
        None,
        None,
        None,
        None,
        Rule.ERROR_QUOTA,
        searchable=False,
    ),
    RouteSpec(
        13,
        "E03",
        RouteType.BRANCH,
        "마포역",
        "아현역",
        19,
        Shape.ROUND_TRIP,
        "05:00",
        "23:30",
        6,
        Rule.FLAKY,
        headway_min=6,
        searchable=False,
        anchors=(
            Anchor(1, "마포역", 37.539500, 126.945900, "마포동"),
            Anchor(5, "공덕역", 37.544300, 126.951600, "공덕동"),
            Anchor(10, "아현역", 37.557400, 126.956200, "아현동"),
        ),
    ),
)

# Missing-data demo routes (02 §5-4, §5-6).
MISSING_STOP_FIELDS_ROUTE = 3  # 4712: ars_id null when seq % 9 == 0, position null when % 11 == 0
MISSING_BUS_FIELDS_ROUTE = 1  # 472: plate null when k % 7 == 3, position null when k % 7 == 5


# --- stop search round (02 §10-6) ---------------------------------------------------------------

# (r, seq) -> (owner r, owner seq). The alias seq still consumes its global stop number, which is
# left unused (a gap), so every other stop id and ARS number stays what it was. Coordinates of each
# pair are identical; build_network() refuses to start otherwise.
STOP_ALIASES: dict[tuple[int, int], tuple[int, int]] = {
    (6, 6): (1, 5),  # 9401 선릉역 -> 472
    (6, 8): (1, 9),  # 9401 강남역 -> 472
    (6, 14): (1, 33),  # 9401 강남역 (opposite) -> 472
    (6, 16): (1, 37),  # 9401 선릉역 (opposite) -> 472
    (2, 20): (1, 21),  # 470 신촌역 -> 472
    (9, 21): (5, 20),  # N47 종로3가역 -> 05 종로3가
    (10, 13): (5, 20),  # 1711 종로3가 -> 05
    (13, 5): (1, 18),  # E03 공덕역 -> 472
    (13, 15): (1, 24),  # E03 공덕역 (opposite) -> 472
}


@dataclass(frozen=True)
class StandaloneStop:
    """A stop no route serves (EX-17). Numbers 900..949 never collide with route stops."""

    number: int
    name: str
    lat: float
    lng: float


STANDALONE_STOPS: tuple[StandaloneStop, ...] = (
    StandaloneStop(900, "광화문광장임시정류장", 37.572500, 126.976900),
)
STANDALONE_NUMBER_RANGE = range(900, 950)

# Board-only stops of the stopless error routes: (route r, stop number, row stop_seq).
VIRTUAL_STOPS: tuple[tuple[int, int, int], ...] = (
    (11, 22, 1),  # E01 at 공덕역 991000022 -> UPSTREAM_UNAVAILABLE row
    (12, 28, 1),  # E02 at 공덕역 건너편 991000028 -> UPSTREAM_QUOTA row
)

# Stop ids whose whole board always fails. Not searchable, no name or ARS.
FAILING_STOP_UNAVAILABLE = str(STOP_ID_BASE + 998)
FAILING_STOP_QUOTA = str(STOP_ID_BASE + 999)
