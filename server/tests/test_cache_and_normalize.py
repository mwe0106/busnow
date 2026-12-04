import asyncio
from datetime import datetime

import pytest

from app.cache import TtlCache
from app.clock import KST
from app.schemas import Congestion, RouteType, ServiceStatus
from app.seoulbus.normalize import arrivals, clock, eta_from_message, lat_lng, route_summary
from app.sources.status import timetable_status


async def test_concurrent_requests_share_one_load():
    cache = TtlCache()
    calls = 0

    async def load():
        nonlocal calls
        calls += 1
        await asyncio.sleep(0.01)
        return calls

    results = await asyncio.gather(*(cache.get_or_load("k", 15, load) for _ in range(10)))
    assert results == [1] * 10
    assert calls == 1


async def test_value_expires_after_ttl():
    now = [0.0]
    cache = TtlCache(clock=lambda: now[0])
    counter = iter(range(10))

    async def load():
        return next(counter)

    assert await cache.get_or_load("k", 15, load) == 0
    now[0] = 14.9
    assert await cache.get_or_load("k", 15, load) == 0
    now[0] = 15.1
    assert await cache.get_or_load("k", 15, load) == 1


async def test_failures_are_not_cached():
    cache = TtlCache()
    attempts = 0

    async def load():
        nonlocal attempts
        attempts += 1
        if attempts == 1:
            raise RuntimeError("upstream down")
        return "ok"

    with pytest.raises(RuntimeError):
        await cache.get_or_load("k", 15, load)
    assert await cache.get_or_load("k", 15, load) == "ok"


@pytest.mark.parametrize(
    ("message", "seconds"),
    [
        ("3분12초후[2번째 전]", 192),
        ("5분후[3번째 전]", 300),
        ("40초후[1번째 전]", 40),
        ("곧 도착", 0),
        ("운행종료", None),
        ("출발대기", None),
    ],
)
def test_eta_from_message(message, seconds):
    assert eta_from_message(message) == seconds


def test_clock_formats():
    assert clock("20261202043000") == "04:30"
    assert clock("0430") == "04:30"
    assert clock("") is None


def test_lat_lng_rejects_out_of_korea():
    assert lat_lng({"gpsX": "127.0", "gpsY": "37.5"}) is not None
    assert lat_lng({"gpsX": "0", "gpsY": "0"}) is None
    assert lat_lng({"gpsX": "37.5", "gpsY": "127.0"}) is None  # swapped


def test_night_route_type_from_name():
    assert route_summary({"busRouteNm": "N47", "routeType": "3"}).type is RouteType.NIGHT
    assert route_summary({"busRouteNm": "472", "routeType": "3"}).type is RouteType.TRUNK
    assert route_summary({"busRouteNm": "강남01", "routeType": "2"}).type is RouteType.VILLAGE


def test_arrival_new_fields_mapping():
    first, second = arrivals(
        {
            "arrmsg1": "3분12초후[2번째 전]",
            "vehId1": "111",
            "busType1": "1",
            "rerdie_Div1": "4",
            "reride_Num1": "5",
            "arrmsg2": "8분후[5번째 전]",
            "rerdie_Div2": "2",
            "reride_Num2": "5",
        }
    )
    assert (first.vehicle_id, first.low_floor, first.congestion) == (
        "111",
        True,
        Congestion.CROWDED,
    )
    assert second.congestion is Congestion.UNKNOWN  # reride_Num only means congestion when Div=4


def test_arrival_without_eta_is_none_and_second_moves_up():
    assert arrivals({"arrmsg1": "운행종료", "arrmsg2": "운행종료"}) == (None, None)
    first, second = arrivals({"arrmsg1": "출발대기", "arrmsg2": "5분후[3번째 전]"})
    assert first.eta_seconds == 300 and second is None


def test_timetable_status():
    morning = datetime(2026, 12, 3, 8, 10, tzinfo=KST)
    assert timetable_status(morning, "04:00", "23:00", False) is ServiceStatus.RUNNING
    assert timetable_status(morning, "23:30", "03:50", False) is ServiceStatus.ENDED
    late = datetime(2026, 12, 3, 4, 30, tzinfo=KST)  # within 60 min after 03:50 last bus
    assert timetable_status(late, "23:30", "03:50", False) is ServiceStatus.RUNNING
    assert timetable_status(morning, None, None, False) is ServiceStatus.UNKNOWN
    assert timetable_status(morning, None, None, True) is ServiceStatus.RUNNING


async def test_expired_entries_are_pruned():
    now = [0.0]
    cache = TtlCache(clock=lambda: now[0], prune_above=3)

    async def load():
        return 1

    for i in range(3):
        await cache.get_or_load(f"slot{i}", 15, load)
    now[0] = 20.0
    await cache.get_or_load("slot3", 15, load)  # 4 entries > 3 -> expired ones dropped
    assert len(cache) == 1
