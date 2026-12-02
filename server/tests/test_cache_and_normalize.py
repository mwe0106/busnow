import asyncio

import pytest

from app.cache import TtlCache
from app.seoulbus.normalize import clock, eta_from_message, lat_lng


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
